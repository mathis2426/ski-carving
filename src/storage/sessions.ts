import { Directory, File, Paths } from 'expo-file-system';

import { GpsPoint, MotionSample, SessionSummary } from '../analysis/types';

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

const MOTION_HEADER = 't,gx,gy,gz,rx,ry,rz,ax,ay,az\n';
const GPS_HEADER = 't,lat,lon,alt,speed,acc\n';

const fileIn = (id: string, name: string, header: string) => {
  const f = new File(sessionDir(id), name);
  if (!f.exists) {
    f.create();
    f.writeSync(header);
  }
  return f;
};

const num = (x: number | null, d: number) => (x == null || !Number.isFinite(x) ? '' : x.toFixed(d));

/** Ajoute des échantillons à la fin des fichiers bruts (sauvegarde au fil de l'eau). */
export async function appendRaw(id: string, motion: MotionSample[], gps: GpsPoint[]) {
  if (motion.length) {
    const lines = motion
      .map((s) => [s.t.toFixed(3), ...[s.gx, s.gy, s.gz, s.rx, s.ry, s.rz, s.ax, s.ay, s.az].map((v) => v.toFixed(4))].join(','))
      .join('\n');
    await fileIn(id, 'motion.csv', MOTION_HEADER).write(lines + '\n', { append: true });
  }
  if (gps.length) {
    const lines = gps
      .map((p) => [p.t.toFixed(2), p.lat.toFixed(7), p.lon.toFixed(7), num(p.alt, 1), num(p.speed, 2), num(p.acc, 1)].join(','))
      .join('\n');
    await fileIn(id, 'gps.csv', GPS_HEADER).write(lines + '\n', { append: true });
  }
}

export async function saveSummary(summary: SessionSummary) {
  const f = new File(sessionDir(summary.id), 'summary.json');
  if (!f.exists) f.create();
  await f.write(JSON.stringify(summary));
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
