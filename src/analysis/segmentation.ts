import { GpsPoint } from './types';
import { haversine } from './math';

export type Activity = 'descent' | 'lift' | 'stop';

/** Réglages de détection des descentes. À ajuster après les tests sur les pistes. */
export const SEGMENT = {
  /** Fenêtre (s) utilisée pour lisser la vitesse verticale */
  window: 12,
  /** Vitesse verticale (m/s) en dessous de laquelle on descend */
  descentVz: -0.35,
  /** Vitesse verticale (m/s) au-dessus de laquelle on monte (télésiège) */
  liftVz: 0.3,
  /** Vitesse horizontale minimale (m/s) pour une descente */
  descentSpeed: 2.5,
  /** Coupure maximale (s) fusionnée dans une même descente (arrêt court) */
  mergeGap: 25,
  /** Descente minimale */
  minDuration: 30,
  minDrop: 25,
};

type Window = { vz: number; speed: number };

function windowStats(points: GpsPoint[], i: number, half: number): Window | null {
  const t = points[i].t;
  let a = i;
  let b = i;
  while (a > 0 && t - points[a - 1].t <= half) a--;
  while (b < points.length - 1 && points[b + 1].t - t <= half) b++;
  const p = points[a];
  const q = points[b];
  const dt = q.t - p.t;
  if (dt < 3 || p.alt == null || q.alt == null) return null;
  let dist = 0;
  for (let k = a + 1; k <= b; k++) dist += haversine(points[k - 1].lat, points[k - 1].lon, points[k].lat, points[k].lon);
  return { vz: (q.alt - p.alt) / dt, speed: dist / dt };
}

/** Activité à chaque point GPS. */
export function classify(points: GpsPoint[]): Activity[] {
  return points.map((_, i) => {
    const w = windowStats(points, i, SEGMENT.window / 2);
    if (!w) return 'stop';
    if (w.vz <= SEGMENT.descentVz && w.speed >= SEGMENT.descentSpeed) return 'descent';
    if (w.vz >= SEGMENT.liftVz) return 'lift';
    return 'stop';
  });
}

/** Activité actuelle d'après les dernières secondes de GPS (pour l'écran en direct). */
export function currentActivity(points: GpsPoint[]): Activity {
  if (points.length < 3) return 'stop';
  const recent = points.filter((p) => points[points.length - 1].t - p.t <= SEGMENT.window);
  const w = windowStats(recent, recent.length - 1, SEGMENT.window);
  if (!w) return 'stop';
  if (w.vz <= SEGMENT.descentVz && w.speed >= SEGMENT.descentSpeed) return 'descent';
  if (w.vz >= SEGMENT.liftVz) return 'lift';
  return 'stop';
}

/** Intervalles [début, fin] des descentes, en secondes Unix. */
export function findRuns(points: GpsPoint[]): [number, number][] {
  const acts = classify(points);
  const raw: [number, number][] = [];
  let start: number | null = null;
  for (let i = 0; i < points.length; i++) {
    if (acts[i] === 'descent') {
      if (start == null) start = i;
    } else if (start != null) {
      raw.push([start, i - 1]);
      start = null;
    }
  }
  if (start != null) raw.push([start, points.length - 1]);

  // Fusionne les arrêts courts, mais jamais à travers une montée en télésiège.
  const merged: [number, number][] = [];
  for (const seg of raw) {
    const last = merged[merged.length - 1];
    if (last && points[seg[0]].t - points[last[1]].t <= SEGMENT.mergeGap) {
      const between = acts.slice(last[1], seg[0]);
      if (!between.includes('lift')) {
        last[1] = seg[1];
        continue;
      }
    }
    merged.push([seg[0], seg[1]]);
  }

  return merged
    .filter(([a, b]) => {
      const dur = points[b].t - points[a].t;
      const altA = points[a].alt;
      const altB = points[b].alt;
      const drop = altA != null && altB != null ? altA - altB : 0;
      return dur >= SEGMENT.minDuration && drop >= SEGMENT.minDrop;
    })
    .map(([a, b]) => [points[a].t, points[b].t]);
}
