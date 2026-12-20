import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import HeadphoneMotion, { HeadphoneMotionSample, SensorLocation } from '../../modules/headphone-motion';
import { analyzeRun } from '../analysis/run';
import { analyzeSession } from '../analysis/session';
import { currentActivity, findRuns, Activity, SEGMENT } from '../analysis/segmentation';
import { CalibStep, LiveEdge } from '../analysis/liveEdge';
import { lateralSignal } from '../analysis/turns';
import { GpsPoint, MotionSample, RunAnalysis, SessionSummary } from '../analysis/types';
import { currentPosition, getStations } from '../conditions/store';
import { identifyDay } from '../pistes/dayService';
import { ensureMap } from '../pistes/mapStore';
import { appendRaw, saveSummary } from '../storage/sessions';
import { createMotionClock } from './clock';

const LOCATION_TASK = 'ski-carving-location';

export type RecorderState = {
  status: 'idle' | 'recording' | 'paused' | 'saving';
  sessionId: string | null;
  startedAt: number | null;
  /** Secondes enregistrées (pauses exclues) */
  elapsed: number;
  activity: Activity;
  /** Capteur AirPod */
  sensorConnected: boolean;
  sensorLocation: SensorLocation | null;
  sensorHz: number;
  /** Secondes sans données de l'AirPod pendant l'enregistrement (0 si tout va bien) */
  sensorSilentS: number;
  gpsReady: boolean;
  gpsAccuracy: number | null;
  /** Inclinaison latérale actuelle (degrés, positive à droite) */
  liveEdge: number;
  /** false tant que le côté (gauche / droite) de l'inclinaison n'est pas connu (avant le premier virage) */
  liveSideKnown: boolean;
  /** true pendant la calibration « skis à plat » */
  calibrating: boolean;
  /** Étape de calibration : 'flat' (rester à plat), 'tilt' (pencher à droite), 'ready' */
  calibStep: CalibStep;
  /** Calibration passée en mode automatique faute de geste « penche à droite » */
  calibAuto: boolean;
  speedKmh: number;
  runs: RunAnalysis[];
  liveTurns: number;
  error: string | null;
};

let state: RecorderState = {
  status: 'idle',
  sessionId: null,
  startedAt: null,
  elapsed: 0,
  activity: 'stop',
  sensorConnected: false,
  sensorLocation: null,
  sensorHz: 0,
  sensorSilentS: 0,
  gpsReady: false,
  gpsAccuracy: null,
  liveEdge: 0,
  liveSideKnown: false,
  calibrating: false,
  calibStep: 'ready',
  calibAuto: false,
  speedKmh: 0,
  runs: [],
  liveTurns: 0,
  error: null,
};

const listeners = new Set<() => void>();
const set = (patch: Partial<RecorderState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getState = () => state;

// ---------------------------------------------------------------- données en mémoire
let motion: MotionSample[] = [];
let gps: GpsPoint[] = [];
let pendingMotion: MotionSample[] = [];
let pendingGps: GpsPoint[] = [];
const clock = createMotionClock();
let recentTimes: number[] = [];
let lastSampleWall = 0;
let lastRunEnd = 0;
let elapsedBefore = 0;
let resumedAt = 0;
let timers: ReturnType<typeof setInterval>[] = [];
const liveEdge = new LiveEdge();
let liveAngle = 0;

// Canal rapide pour la jauge : notifié à chaque mesure de l'AirPod (~25 Hz), sans re-rendre tout l'écran.
const liveListeners = new Set<() => void>();
export const subscribeLive = (l: () => void) => {
  liveListeners.add(l);
  return () => liveListeners.delete(l);
};
export const getLiveAngle = () => liveAngle;
function setLiveAngle(a: number) {
  liveAngle = a;
  liveListeners.forEach((l) => l());
}

const recording = () => state.status === 'recording';

// ---------------------------------------------------------------- capteur AirPod
let sensorStarted = false;

function onMotion(s: HeadphoneMotionSample) {
  const wall = Date.now() / 1000;
  const t = clock.toUnix(s.timestamp, wall);
  lastSampleWall = wall;
  recentTimes.push(t);
  if (state.sensorLocation !== s.sensorLocation) set({ sensorLocation: s.sensorLocation });
  if (!recording()) return;
  const m: MotionSample = { t, gx: s.gravX, gy: s.gravY, gz: s.gravZ, rx: s.rotX, ry: s.rotY, rz: s.rotZ, ax: s.accX, ay: s.accY, az: s.accZ };
  setLiveAngle(liveEdge.push(m));
  // Passage d'une étape de calibration à l'autre : vibration et mise à jour immédiates.
  if (liveEdge.calibStep !== state.calibStep) tickLive();
  motion.push(m);
  pendingMotion.push(m);
}

/** Démarre la lecture de l'AirPod (sans enregistrer) pour afficher son état. */
export function startSensor() {
  if (sensorStarted || !HeadphoneMotion) return;
  sensorStarted = true;
  HeadphoneMotion.addListener('onMotion', onMotion);
  HeadphoneMotion.addListener('onConnection', (e) => setConnected(e.connected));
  HeadphoneMotion.addListener('onError', (e) => set({ error: e.message }));
  HeadphoneMotion.start();
  // État du capteur, rafraîchi chaque seconde même hors enregistrement.
  setInterval(() => {
    const now = Date.now() / 1000;
    const last = recentTimes[recentTimes.length - 1];
    recentTimes = recentTimes.filter((t) => last - t <= 2);
    const span = recentTimes.length > 1 ? recentTimes[recentTimes.length - 1] - recentTimes[0] : 0;
    const hz = span > 0 && now - lastSampleWall < 2 ? (recentTimes.length - 1) / span : 0;
    const connected = now - lastSampleWall < 2;
    if (Math.abs(hz - state.sensorHz) > 0.5) set({ sensorHz: hz });
    setConnected(connected);
  }, 1000);
}

/** Dernière vibration « AirPod perdu » : pas plus d'une toutes les 30 s si la liaison clignote. */
let lastLostBuzz = 0;

function setConnected(connected: boolean) {
  if (connected === state.sensorConnected) return;
  // AirPod perdu en pleine session : on prévient (bandeau rouge + vibration).
  const now = Date.now() / 1000;
  if (!connected && recording() && now - lastLostBuzz >= 30) {
    lastLostBuzz = now;
    buzz('warning');
  }
  set({ sensorConnected: connected });
}

// ---------------------------------------------------------------- GPS en arrière-plan
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  for (const l of data.locations) onLocation(l);
});

function onLocation(l: Location.LocationObject) {
  const p: GpsPoint = {
    t: l.timestamp / 1000,
    lat: l.coords.latitude,
    lon: l.coords.longitude,
    alt: l.coords.altitude ?? null,
    speed: l.coords.speed ?? null,
    acc: l.coords.accuracy ?? null,
  };
  set({ gpsReady: true, gpsAccuracy: p.acc, speedKmh: p.speed != null && p.speed >= 0 ? p.speed * 3.6 : state.speedKmh });
  if (!recording()) return;
  gps.push(p);
  pendingGps.push(p);
}

// Les démarrages / arrêts du GPS sont exécutés dans l'ordre des appels : sans ça, un
// « Pause » puis « Reprendre » rapides pouvaient se croiser et laisser le GPS coupé.
let locationChain: Promise<unknown> = Promise.resolve();
const inOrder = <T>(op: () => Promise<T>): Promise<T> => {
  const p = locationChain.then(op, op);
  locationChain = p.catch(() => undefined);
  return p;
};

const startLocation = () => inOrder(startLocationNow);
const stopLocation = () => inOrder(stopLocationNow);

async function startLocationNow() {
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType.Fitness,
    timeInterval: 1000,
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
  });
}

async function stopLocationNow() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}

// ---------------------------------------------------------------- retours haptiques
/** Vibration discrète ; sans effet (et sans erreur) si l'iPhone est verrouillé ou sans moteur haptique. */
const buzz = (kind: 'success' | 'warning' | 'light') => {
  const p =
    kind === 'light'
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  p.catch(() => undefined);
};

// ---------------------------------------------------------------- calculs en direct
function tickLive() {
  const now = Date.now() / 1000;
  const elapsed = elapsedBefore + (recording() ? now - resumedAt : 0);
  const calibrating = liveEdge.calibrating;
  // Depuis quand l'AirPod n'envoie plus rien (ou depuis la reprise, s'il n'a jamais rien envoyé).
  const silent = recording() ? Math.floor(now - Math.max(lastSampleWall, resumedAt)) : 0;
  const sensorSilentS = silent >= 3 ? silent : 0;
  // Calibration terminée : on peut partir.
  const calibStep = liveEdge.calibStep;
  if (calibStep !== state.calibStep) {
    // À plat validé → « penche à droite » (vibration légère) ; geste validé → c'est parti.
    if (calibStep === 'tilt') buzz('light');
    if (calibStep === 'ready' && state.calibrating) buzz(liveEdge.autoMode ? 'warning' : 'success');
  }
  set({ elapsed, activity: currentActivity(gps), liveEdge: liveAngle, liveSideKnown: liveEdge.sideKnown, calibrating, calibStep, calibAuto: liveEdge.autoMode, sensorSilentS });
}

function tickRuns() {
  // Cherche les descentes terminées depuis la dernière, et les analyse tout de suite
  // pour les afficher sur le télésiège.
  const now = Date.now() / 1000;
  const window = gps.filter((p) => p.t >= lastRunEnd - 30);
  // On attend que la descente ne puisse plus être prolongée par un arrêt court (fusion),
  // sinon sa suite serait ignorée en direct.
  const found = findRuns(window).filter(([a, b]) => a > lastRunEnd && now - b > SEGMENT.mergeGap + 5);
  if (found.length) {
    const runs = [...state.runs];
    for (const [a, b] of found) {
      runs.push(analyzeRun(runs.length, motion, gps, a, b));
      lastRunEnd = b;
    }
    set({ runs });
    // Descente terminée et analysée : son bilan est prêt sur le télésiège.
    buzz('light');
  }
  // Virages de la descente en cours, approximatifs.
  // Seulement les 4 dernières minutes : pas de parcours des 360 000 échantillons toutes les 5 s.
  const current = state.activity === 'descent' ? motion.slice(-25 * 240).filter((m) => m.t > lastRunEnd) : [];
  if (current.length > 100) {
    const lat = lateralSignal(current);
    let n = 0;
    if (lat) for (let i = 1; i < lat.angle.length; i++) if (Math.sign(lat.angle[i]) !== Math.sign(lat.angle[i - 1]) && Math.abs(lat.angle[i]) > 2) n++;
    set({ liveTurns: n });
  } else if (state.liveTurns) set({ liveTurns: 0 });
}

// Une seule écriture à la fois dans les CSV : deux ajouts simultanés pouvaient s'entrelacer.
let flushChain: Promise<void> = Promise.resolve();

function flush(): Promise<void> {
  flushChain = flushChain.then(flushNow);
  return flushChain;
}

async function flushNow() {
  const id = state.sessionId;
  if (!id) return;
  const m = pendingMotion;
  const g = pendingGps;
  if (!m.length && !g.length) return;
  pendingMotion = [];
  pendingGps = [];
  try {
    await appendRaw(id, m, g);
  } catch (e) {
    // On garde les données pour la prochaine tentative (si c'est toujours la même session).
    if (state.sessionId === id) {
      pendingMotion = m.concat(pendingMotion);
      pendingGps = g.concat(pendingGps);
    }
    set({ error: `Sauvegarde impossible : ${String(e)}` });
  }
}

// ---------------------------------------------------------------- commandes
let starting = false;

export async function start(): Promise<boolean> {
  if (state.status === 'recording' || state.status === 'paused') return true;
  // Double appui sur « Démarrer » ou sauvegarde en cours : on ne relance pas tout.
  if (starting || state.status === 'saving') return false;
  starting = true;
  try {
    return await startNow();
  } finally {
    starting = false;
  }
}

async function startNow(): Promise<boolean> {
  set({ error: null });
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) {
    set({ error: "Autorise la localisation pour mesurer tes descentes." });
    return false;
  }
  // Toujours : nécessaire pour continuer quand l'iPhone est verrouillé.
  await Location.requestBackgroundPermissionsAsync();
  startSensor();
  motion = [];
  gps = [];
  pendingMotion = [];
  pendingGps = [];
  lastRunEnd = 0;
  elapsedBefore = 0;
  resumedAt = Date.now() / 1000;
  liveEdge.calibrate();
  setLiveAngle(0);
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  set({ status: 'recording', sessionId: id, startedAt: Date.now() / 1000, runs: [], liveTurns: 0, elapsed: 0, calibrating: true, calibStep: 'flat', calibAuto: false, liveEdge: 0, liveSideKnown: false });
  try {
    await startLocation();
  } catch (e) {
    set({ status: 'idle', sessionId: null, startedAt: null, error: `GPS indisponible : ${String(e)}` });
    return false;
  }
  prefetchStation();
  timers.forEach(clearInterval);
  timers = [setInterval(tickLive, 250), setInterval(tickRuns, 5000), setInterval(flush, 10000)];
  return true;
}

/**
 * Au démarrage, on a souvent encore du réseau au pied des pistes : on en profite pour télécharger
 * la carte des pistes et les stations, utilisées sans réseau en fin de journée.
 */
function prefetchStation() {
  currentPosition()
    .then((p) => (p ? Promise.all([ensureMap(p.lat, p.lon), getStations()]) : null))
    .catch(() => undefined);
}

/** Recalibre : rester immobile 1,5 s skis à plat, puis pencher le pied vers la droite. */
export function recalibrate() {
  liveEdge.calibrate();
  setLiveAngle(0);
  set({ calibrating: true, calibStep: 'flat', calibAuto: false, liveEdge: 0, liveSideKnown: false });
}

export async function pause() {
  if (state.status !== 'recording') return;
  elapsedBefore += Date.now() / 1000 - resumedAt;
  set({ status: 'paused', sensorSilentS: 0 });
  try {
    await stopLocation();
  } catch (e) {
    set({ error: `GPS : ${String(e)}` });
  }
  await flush();
}

export async function resume() {
  if (state.status !== 'paused') return;
  resumedAt = Date.now() / 1000;
  set({ status: 'recording' });
  try {
    await startLocation();
  } catch (e) {
    set({ error: `GPS indisponible : ${String(e)}` });
  }
}

/** Termine la journée : analyse complète, sauvegarde, et renvoie le résumé. */
export async function stop(): Promise<SessionSummary | null> {
  if (!state.sessionId || state.status === 'idle' || state.status === 'saving') return null;
  const id = state.sessionId;
  const startedAt = state.startedAt ?? Date.now() / 1000;
  set({ status: 'saving' });
  timers.forEach(clearInterval);
  timers = [];
  try {
    return await finishSession(id, startedAt);
  } catch (e) {
    set({ error: `Analyse ou sauvegarde impossible : ${String(e)}` });
    return null;
  } finally {
    // Quoi qu'il arrive, on ne reste pas bloqué sur « Analyse de ta journée… ».
    motion = [];
    gps = [];
    pendingMotion = [];
    pendingGps = [];
    set({ status: 'idle', sessionId: null, startedAt: null, runs: [], liveTurns: 0, elapsed: 0, sensorSilentS: 0 });
  }
}

async function finishSession(id: string, startedAt: number): Promise<SessionSummary> {
  try {
    await stopLocation();
  } catch {
    // Le GPS est peut-être déjà arrêté : on analyse quand même.
  }
  await flush();
  let place: string | null = null;
  const first = gps[0];
  if (first) {
    try {
      const [addr] = await Location.reverseGeocodeAsync({ latitude: first.lat, longitude: first.lon });
      place = addr?.city ?? addr?.subregion ?? addr?.region ?? null;
    } catch {
      place = null;
    }
  }
  const summary = analyzeSession(id, startedAt, Date.now() / 1000, place, motion, gps);
  await saveSummary(summary);
  // Pistes de la journée : en arrière-plan, sans retarder l'affichage du bilan.
  identifyDay(id, gps).catch(() => undefined);
  return summary;
}
