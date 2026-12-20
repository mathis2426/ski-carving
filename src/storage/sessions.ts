import { Directory, File, Paths } from 'expo-file-system';

import { GpsPoint, MotionSample, SessionSummary } from '../analysis/types';
import { cleanPlace } from '../theme';
import { GPS_HEADER, MOTION_HEADER, gpsLines, motionLines, parseGpsCsv } from './csv';

const root = () => {
  const dir = new Directory(Paths.document, 'sessions');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

export const sessionDir = (id: string) => {
  const dir = new Directory(root(), id);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

const fileIn = (id: string, name: string, header: string) => {
  const f = new File(sessionDir(id), name);
  if (!f.exists) {
    f.create();
    f.writeSync(header);
  }
  return f;
};

/** Ajoute des échantillons à la fin des fichiers bruts (sauvegarde au fil de l'eau). */
export async function appendRaw(id: string, motion: MotionSample[], gps: GpsPoint[]) {
  if (motion.length) await fileIn(id, 'motion.csv', MOTION_HEADER).write(motionLines(motion), { append: true });
  if (gps.length) await fileIn(id, 'gps.csv', GPS_HEADER).write(gpsLines(gps), { append: true });
}

// ---------------------------------------------------------------- changements (pour rafraîchir les écrans)
const changeListeners = new Set<() => void>();
export const onSessionsChanged = (l: () => void) => {
  changeListeners.add(l);
  return () => {
    changeListeners.delete(l);
  };
};
const notifyChanged = () => changeListeners.forEach((l) => l());

export async function saveSummary(summary: SessionSummary) {
  const f = new File(sessionDir(summary.id), 'summary.json');
  if (!f.exists) f.create();
  await f.write(JSON.stringify(summary));
  notifyChanged();
}

/** Supprime une sortie et ses données brutes. */
export function deleteSession(id: string) {
  const dir = new Directory(root(), id);
  if (dir.exists) dir.delete();
  notifyChanged();
}

/** Change le lieu affiché d'une sortie (vide = aucun lieu). */
export async function renameSession(id: string, place: string) {
  const s = await loadSession(id);
  if (!s) return;
  await saveSummary({ ...s, place: cleanPlace(place) });
}

/** true si la sortie a un résumé (summary.json). */
export const hasSummary = (id: string) => new File(root(), id, 'summary.json').exists;

/** Sorties dont l'enregistrement a été interrompu : des CSV, mais pas de summary.json. */
export function orphanSessions(): { id: string; motion: File | null; gps: File | null }[] {
  const out: { id: string; motion: File | null; gps: File | null }[] = [];
  for (const entry of root().list()) {
    if (!(entry instanceof Directory)) continue;
    if (new File(entry, 'summary.json').exists) continue;
    const motion = new File(entry, 'motion.csv');
    const gps = new File(entry, 'gps.csv');
    if (!motion.exists && !gps.exists) continue;
    out.push({ id: entry.name, motion: motion.exists ? motion : null, gps: gps.exists ? gps : null });
  }
  return out;
}

export async function loadSession(id: string): Promise<SessionSummary | null> {
  const f = new File(root(), id, 'summary.json');
  if (!f.exists) return null;
  try {
    return JSON.parse(await f.text()) as SessionSummary;
  } catch {
    return null;
  }
}

/** Toutes les sorties enregistrées, de la plus récente à la plus ancienne. */
export async function listSessions(): Promise<SessionSummary[]> {
  const out: SessionSummary[] = [];
  for (const entry of root().list()) {
    if (!(entry instanceof Directory)) continue;
    const s = await loadSession(entry.name);
    if (s) out.push(s);
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}

/** Points GPS bruts d'une sortie (pour la carte de la journée et la reconnaissance des pistes). */
export async function loadGps(id: string): Promise<GpsPoint[]> {
  const f = new File(root(), id, 'gps.csv');
  if (!f.exists) return [];
  try {
    return parseGpsCsv(await f.text());
  } catch {
    return [];
  }
}
