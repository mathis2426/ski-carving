import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import HeadphoneMotion, { HeadphoneMotionSample, SensorLocation } from '../../modules/headphone-motion';
import { analyzeRun } from '../analysis/run';
import { analyzeSession } from '../analysis/session';
import { currentActivity, findRuns, Activity } from '../analysis/segmentation';
import { LiveEdge } from '../analysis/liveEdge';
import { lateralSignal } from '../analysis/turns';
import { GpsPoint, MotionSample, RunAnalysis, SessionSummary } from '../analysis/types';
import { appendRaw, saveSummary } from '../storage/sessions';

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
  gpsReady: boolean;
  gpsAccuracy: number | null;
  /** Inclinaison latérale actuelle (degrés, positive à droite) */
  liveEdge: number;
  /** true pendant la calibration « skis à plat » */
  calibrating: boolean;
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
  gpsReady: false,
  gpsAccuracy: null,
  liveEdge: 0,
  calibrating: false,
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
let clockOffset: number | null = null;
let recentTimes: number[] = [];
let lastSampleWall = 0;
let lastRunEnd = 0;
let elapsedBefore = 0;
let resumedAt = 0;
let timers: ReturnType<typeof setInterval>[] = [];
const liveEdge = new LiveEdge();
let liveAngle = 0;

const recording = () => state.status === 'recording';

// ---------------------------------------------------------------- capteur AirPod
let sensorStarted = false;

function onMotion(s: HeadphoneMotionSample) {
  const wall = Date.now() / 1000;
  if (clockOffset == null) clockOffset = wall - s.timestamp;
  const t = s.timestamp + clockOffset;
  lastSampleWall = wall;
  recentTimes.push(t);
  if (state.sensorLocation !== s.sensorLocation) set({ sensorLocation: s.sensorLocation });
  if (!recording()) return;
  const m: MotionSample = { t, gx: s.gravX, gy: s.gravY, gz: s.gravZ, rx: s.rotX, ry: s.rotY, rz: s.rotZ, ax: s.accX, ay: s.accY, az: s.accZ };
  liveAngle = liveEdge.push(m);
  motion.push(m);
  pendingMotion.push(m);
}

/** Démarre la lecture de l'AirPod (sans enregistrer) pour afficher son état. */
export function startSensor() {
  if (sensorStarted || !HeadphoneMotion) return;
  sensorStarted = true;
  HeadphoneMotion.addListener('onMotion', onMotion);
  HeadphoneMotion.addListener('onConnection', (e) => set({ sensorConnected: e.connected }));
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
    if (Math.abs(hz - state.sensorHz) > 0.5 || connected !== state.sensorConnected) set({ sensorHz: hz, sensorConnected: connected });
  }, 1000);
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

async function startLocation() {
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType.Fitness,
    timeInterval: 1000,
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
  });
}

async function stopLocation() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}

// ---------------------------------------------------------------- calculs en direct
function tickLive() {
  const now = Date.now() / 1000;
  const elapsed = elapsedBefore + (recording() ? now - resumedAt : 0);
  set({ elapsed, activity: currentActivity(gps), liveEdge: liveAngle, calibrating: liveEdge.calibrating });
}

function tickRuns() {
  // Cherche les descentes terminées depuis la dernière, et les analyse tout de suite
  // pour les afficher sur le télésiège.
  const now = Date.now() / 1000;
  const window = gps.filter((p) => p.t >= lastRunEnd - 30);
  const found = findRuns(window).filter(([a, b]) => a > lastRunEnd && now - b > 20);
  if (found.length) {
    const runs = [...state.runs];
    for (const [a, b] of found) {
      runs.push(analyzeRun(runs.length, motion, gps, a, b));
      lastRunEnd = b;
    }
    set({ runs });
  }
  // Virages de la descente en cours, approximatifs.
  const current = motion.filter((m) => m.t > lastRunEnd);
  if (state.activity === 'descent' && current.length > 100) {
    const lat = lateralSignal(current.slice(-25 * 240));
    let n = 0;
    if (lat) for (let i = 1; i < lat.angle.length; i++) if (Math.sign(lat.angle[i]) !== Math.sign(lat.angle[i - 1]) && Math.abs(lat.angle[i]) > 2) n++;
    set({ liveTurns: n });
  } else if (state.liveTurns) set({ liveTurns: 0 });
}

async function flush() {
  if (!state.sessionId) return;
  const m = pendingMotion;
  const g = pendingGps;
  pendingMotion = [];
  pendingGps = [];
  try {
    await appendRaw(state.sessionId, m, g);
  } catch (e) {
    set({ error: `Sauvegarde impossible : ${String(e)}` });
  }
}

// ---------------------------------------------------------------- commandes
export async function start(): Promise<boolean> {
  if (state.status === 'recording') return true;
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
  liveAngle = 0;
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  set({ status: 'recording', sessionId: id, startedAt: Date.now() / 1000, runs: [], liveTurns: 0, elapsed: 0 });
  await startLocation();
  timers = [setInterval(tickLive, 250), setInterval(tickRuns, 5000), setInterval(flush, 10000)];
  return true;
}

/** Recalibre la position « skis à plat » (rester immobile 1,5 s). */
export function recalibrate() {
  liveEdge.calibrate();
  liveAngle = 0;
  set({ calibrating: true, liveEdge: 0 });
}

export async function pause() {
  if (state.status !== 'recording') return;
  elapsedBefore += Date.now() / 1000 - resumedAt;
  set({ status: 'paused' });
  await stopLocation();
  await flush();
}

export async function resume() {
  if (state.status !== 'paused') return;
  resumedAt = Date.now() / 1000;
  set({ status: 'recording' });
  await startLocation();
}

/** Termine la journée : analyse complète, sauvegarde, et renvoie le résumé. */
export async function stop(): Promise<SessionSummary | null> {
  if (!state.sessionId || state.status === 'idle') return null;
  const id = state.sessionId;
  const startedAt = state.startedAt ?? Date.now() / 1000;
  set({ status: 'saving' });
  timers.forEach(clearInterval);
  timers = [];
  await stopLocation();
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
  motion = [];
  gps = [];
  set({ status: 'idle', sessionId: null, startedAt: null, runs: [], liveTurns: 0, elapsed: 0 });
  return summary;
}
