import { analyzeSession } from '../analysis/session';
import { GpsPoint, MotionSample, SessionSummary } from '../analysis/types';

/**
 * Lecture robuste des CSV bruts écrits pendant l'enregistrement (TypeScript pur, testable sans iPhone).
 * Une coupure (plantage, batterie vide) peut laisser une dernière ligne tronquée, une ligne vide
 * ou des valeurs illisibles : ces lignes sont ignorées au lieu de faire échouer toute la sortie.
 */

export const MOTION_HEADER = 't,gx,gy,gz,rx,ry,rz,ax,ay,az\n';
export const GPS_HEADER = 't,lat,lon,alt,speed,acc\n';

const num = (x: number | null, d: number) => (x == null || !Number.isFinite(x) ? '' : x.toFixed(d));

/** Lignes CSV (terminées par un retour à la ligne) pour des échantillons AirPod. */
export const motionLines = (motion: MotionSample[]) =>
  motion.map((s) => [s.t.toFixed(3), ...[s.gx, s.gy, s.gz, s.rx, s.ry, s.rz, s.ax, s.ay, s.az].map((v) => v.toFixed(4))].join(',') + '\n').join('');

/** Lignes CSV (terminées par un retour à la ligne) pour des points GPS. */
export const gpsLines = (gps: GpsPoint[]) =>
  gps.map((p) => [p.t.toFixed(2), p.lat.toFixed(7), p.lon.toFixed(7), num(p.alt, 1), num(p.speed, 2), num(p.acc, 1)].join(',') + '\n').join('');

/** Appelle `fn` pour chaque ligne complète (terminée par un retour à la ligne), sans découper tout le texte d'un coup. */
function eachLine(text: string, fn: (line: string) => void) {
  let i = 0;
  while (i < text.length) {
    const j = text.indexOf('\n', i);
    // Pas de retour à la ligne final : la dernière ligne a pu être coupée en pleine écriture.
    if (j === -1) return;
    const line = text.slice(i, j).trim();
    if (line) fn(line);
    i = j + 1;
  }
}

const isHeader = (line: string) => line.startsWith('t,');

/** Nombre obligatoire : null si absent ou illisible. */
const req = (v: string | undefined) => {
  if (v == null || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

/** Nombre facultatif : null si vide ; undefined si illisible (ligne à rejeter). */
const opt = (v: string): number | null | undefined => {
  if (v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : undefined;
};

/** Garde les échantillons dans l'ordre du temps (au cas où deux écritures se seraient croisées). */
function inTimeOrder<T extends { t: number }>(xs: T[]): T[] {
  for (let i = 1; i < xs.length; i++) if (xs[i].t < xs[i - 1].t) return xs.sort((a, b) => a.t - b.t);
  return xs;
}

export function parseMotionCsv(text: string): MotionSample[] {
  const out: MotionSample[] = [];
  eachLine(text, (line) => {
    if (isHeader(line)) return;
    const f = line.split(',');
    if (f.length !== 10) return;
    const v = f.map(req);
    if (v.some((x) => x == null)) return;
    const [t, gx, gy, gz, rx, ry, rz, ax, ay, az] = v as number[];
    if (t <= 0) return;
    out.push({ t, gx, gy, gz, rx, ry, rz, ax, ay, az });
  });
  return inTimeOrder(out);
}

export function parseGpsCsv(text: string): GpsPoint[] {
  const out: GpsPoint[] = [];
  eachLine(text, (line) => {
    if (isHeader(line)) return;
    const f = line.split(',');
    if (f.length !== 6) return;
    const t = req(f[0]);
    const lat = req(f[1]);
    const lon = req(f[2]);
    if (t == null || lat == null || lon == null || t <= 0) return;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const alt = opt(f[3]);
    const speed = opt(f[4]);
    const acc = opt(f[5]);
    if (alt === undefined || speed === undefined || acc === undefined) return;
    out.push({ t, lat, lon, alt, speed, acc });
  });
  return inTimeOrder(out);
}

/** Heure de début d'après l'identifiant de session (`2026-12-20T09-15-30-123Z`), en secondes Unix. */
export function startFromId(id: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(id);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`);
  return Number.isFinite(ms) ? ms / 1000 : null;
}

/**
 * Reconstruit le résumé d'une sortie interrompue à partir de ses CSV.
 * Renvoie null s'il n'y a aucune donnée exploitable.
 */
export function rebuildSummary(id: string, motionText: string, gpsText: string, place: string | null = null): SessionSummary | null {
  const motion = parseMotionCsv(motionText);
  const gps = parseGpsCsv(gpsText);
  if (!motion.length && !gps.length) return null;
  const firstT = Math.min(motion[0]?.t ?? Infinity, gps[0]?.t ?? Infinity);
  const lastT = Math.max(motion[motion.length - 1]?.t ?? -Infinity, gps[gps.length - 1]?.t ?? -Infinity);
  const startedAt = startFromId(id) ?? firstT;
  return analyzeSession(id, startedAt, Math.max(startedAt, lastT), place, motion, gps);
}
