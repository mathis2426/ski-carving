import { classify } from '../analysis/segmentation';
import { GpsPoint, RunAnalysis } from '../analysis/types';
import { pisteKey } from './osm';
import { Couleur, DayInfo, DayLift, DayRun, DaySegment, LatLon, Lift, Piste, SkiMap } from './types';

/**
 * Reconnaissance des pistes et des remontées à partir du GPS (TypeScript pur, testable sans iPhone).
 * Chaque point GPS d'une descente est rapproché des pistes voisines ; un lissage (Viterbi) évite de
 * sauter d'une piste à l'autre à chaque croisement.
 */
export const MATCH = {
  /** Distance (m) au-delà de laquelle une piste n'est plus candidate */
  maxDistM: 45,
  /** Écart type (m) de l'erreur GPS + largeur de piste */
  sigmaM: 15,
  /** Coût d'un point « hors piste » (en unités de (d/σ)²/2) */
  offCost: 4.5,
  /** Coût d'un changement de piste */
  switchCost: 3,
  /** Morceau minimal (s) : plus court, il est rattaché à ses voisins */
  minSegmentS: 12,
  /** Distance médiane max (m) entre le GPS et une remontée pour la reconnaître */
  liftMaxDistM: 60,
  /** Montée minimale (s) pour compter une remontée */
  liftMinS: 60,
  /** Précision GPS (m) au-delà de laquelle un point est ignoré */
  maxAccM: 50,
};

// ---------------------------------------------------------------- géométrie locale (mètres)
type XY = [number, number];
type Projector = (p: LatLon) => XY;

export function projector(lat0: number, lon0: number): Projector {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  return ([lat, lon]) => [(lon - lon0) * kx, (lat - lat0) * ky];
}

function distToSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return Math.sqrt(x * x + y * y);
}

function inside(p: XY, poly: XY[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

type Shape = { xy: XY[]; area: boolean; minX: number; maxX: number; minY: number; maxY: number };

function shape(line: LatLon[], proj: Projector, area = false): Shape {
  const xy = line.map(proj);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of xy) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { xy, area, minX, maxX, minY, maxY };
}

/** Distance (m) d'un point à une forme, Infinity si plus loin que `limit`. */
function distTo(p: XY, s: Shape, limit: number): number {
  if (p[0] < s.minX - limit || p[0] > s.maxX + limit || p[1] < s.minY - limit || p[1] > s.maxY + limit) return Infinity;
  if (s.area && inside(p, s.xy)) return 0;
  let d = Infinity;
  for (let i = 1; i < s.xy.length; i++) d = Math.min(d, distToSegment(p, s.xy[i - 1], s.xy[i]));
  return d;
}

const segLen = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// ---------------------------------------------------------------- pistes d'une descente
type Group = { key: string; name: string | null; color: Couleur; shapes: Shape[] };

/** Regroupe les morceaux d'une même piste (même nom, même couleur). */
function groups(pistes: Piste[], proj: Projector): Group[] {
  const byKey = new Map<string, Group>();
  for (const p of pistes) {
    const key = pisteKey(p);
    let g = byKey.get(key);
    if (!g) byKey.set(key, (g = { key, name: p.name, color: p.color, shapes: [] }));
    g.shapes.push(shape(p.line, proj, p.area));
  }
  return [...byKey.values()];
}

/** Morceaux de pistes parcourus pendant une descente. */
export function matchRun(points: GpsPoint[], gs: Group[], proj: Projector): DaySegment[] {
  const pts = points.filter((p) => p.acc == null || p.acc <= MATCH.maxAccM);
  if (pts.length < 2) return [];
  const xy = pts.map((p) => proj([p.lat, p.lon]));
  // Coût d'observation de chaque piste pour un point (dernier état = « hors piste »), calculé au fil de l'eau.
  const n = gs.length;
  const OFF = n;
  const costAt = (p: XY) => {
    const c = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) {
      let d = Infinity;
      for (const s of gs[k].shapes) d = Math.min(d, distTo(p, s, MATCH.maxDistM));
      c[k] = d <= MATCH.maxDistM ? 0.5 * (d / MATCH.sigmaM) ** 2 : Infinity;
    }
    c[OFF] = MATCH.offCost;
    return c;
  };
  // Viterbi : chemin de coût minimal.
  let prev = costAt(xy[0]);
  const back: Int32Array[] = [];
  for (let i = 1; i < xy.length; i++) {
    const cost = costAt(xy[i]);
    let best = 0;
    for (let k = 1; k <= n; k++) if (prev[k] < prev[best]) best = k;
    const cur = new Float64Array(n + 1);
    const from = new Int32Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const stay = prev[k];
      const jump = prev[best] + MATCH.switchCost;
      if (stay <= jump) {
        cur[k] = stay + cost[k];
        from[k] = k;
      } else {
        cur[k] = jump + cost[k];
        from[k] = best;
      }
    }
    back.push(from);
    prev = cur;
  }
  let state = 0;
  for (let k = 1; k <= n; k++) if (prev[k] < prev[state]) state = k;
  const states = new Int32Array(xy.length);
  states[xy.length - 1] = state;
  for (let i = xy.length - 1; i > 0; i--) states[i - 1] = state = back[i - 1][state];

  // Morceaux consécutifs sur la même piste.
  type Raw = { s: number; a: number; b: number };
  let raw: Raw[] = [];
  for (let i = 0; i < xy.length; i++) {
    const last = raw[raw.length - 1];
    if (last && last.s === states[i]) last.b = i;
    else raw.push({ s: states[i], a: i, b: i });
  }
  // Les morceaux trop courts sont rattachés au voisin le plus long.
  const dur = (r: Raw) => pts[r.b].t - pts[r.a].t;
  let changed = true;
  while (changed && raw.length > 1) {
    changed = false;
    let shortest = -1;
    for (let i = 0; i < raw.length; i++) if (dur(raw[i]) < MATCH.minSegmentS && (shortest < 0 || dur(raw[i]) < dur(raw[shortest]))) shortest = i;
    if (shortest < 0) break;
    const left = raw[shortest - 1];
    const right = raw[shortest + 1];
    const into = !left ? right : !right ? left : dur(left) >= dur(right) ? left : right;
    into.a = Math.min(into.a, raw[shortest].a);
    into.b = Math.max(into.b, raw[shortest].b);
    raw.splice(shortest, 1);
    // Deux voisins devenus contigus sur la même piste ne font plus qu'un.
    const merged: Raw[] = [];
    for (const r of raw) {
      const last = merged[merged.length - 1];
      if (last && last.s === r.s) last.b = r.b;
      else merged.push(r);
    }
    raw = merged;
    changed = true;
  }
  return raw.map((r, i) => {
    // Un morceau finit là où commence le suivant : pas de trou entre deux pistes.
    const end = raw[i + 1] ? raw[i + 1].a : r.b;
    let distanceM = 0;
    for (let k = r.a + 1; k <= end; k++) distanceM += segLen(xy[k - 1], xy[k]);
    const g = r.s === OFF ? null : gs[r.s];
    return { key: g?.key ?? null, name: g?.name ?? null, color: g?.color ?? 'inconnue', start: pts[r.a].t, end: pts[end].t, distanceM: Math.round(distanceM) };
  });
}

// ---------------------------------------------------------------- remontées
function matchLift(points: GpsPoint[], lifts: { lift: Lift; shape: Shape }[], proj: Projector): Lift | null {
  const pts = points.filter((p) => p.acc == null || p.acc <= MATCH.maxAccM);
  if (pts.length < 5 || !lifts.length) return null;
  const xy = pts.map((p) => proj([p.lat, p.lon]));
  let best: Lift | null = null;
  let bestD = Infinity;
  for (const { lift, shape: s } of lifts) {
    const ds = xy.map((p) => distTo(p, s, MATCH.liftMaxDistM * 2)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const median = ds[Math.floor(ds.length / 2)];
    if (median < bestD) {
      bestD = median;
      best = lift;
    }
  }
  return bestD <= MATCH.liftMaxDistM ? best : null;
}

/** Montées en remontée mécanique : blocs de points « montée » assez longs. */
function liftRides(gps: GpsPoint[]): [number, number][] {
  const acts = classify(gps);
  // Indices [début, fin] des blocs de montée.
  const out: [number, number][] = [];
  let a = -1;
  for (let i = 0; i <= gps.length; i++) {
    const up = i < gps.length && acts[i] === 'lift';
    if (up && a < 0) a = i;
    if (!up && a >= 0) {
      const last = out[out.length - 1];
      // Un arrêt court du télésiège ne coupe pas la montée en deux… sauf s'il y a eu une descente entre les deux.
      const descended = last ? acts.slice(last[1] + 1, a).includes('descent') : false;
      if (last && gps[a].t - gps[last[1]].t <= 45 && !descended) last[1] = i - 1;
      else out.push([a, i - 1]);
      a = -1;
    }
  }
  return out.map(([i, j]): [number, number] => [gps[i].t, gps[j].t]).filter(([s, e]) => e - s >= MATCH.liftMinS);
}

// ---------------------------------------------------------------- journée
/** Premier indice dont le temps est ≥ t (points triés par temps). */
function firstAtOrAfter(gps: GpsPoint[], t: number): number {
  let lo = 0;
  let hi = gps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (gps[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const emptyByColor = (): Record<Couleur, number> => ({ verte: 0, bleue: 0, rouge: 0, noire: 0, inconnue: 0 });

/** Journée vide : pas de carte des pistes (encore) disponible. */
export function dayWithoutMap(gps: GpsPoint[], station: string | null, status: 'no-map' | 'no-pistes' | 'no-gps', now: number): DayInfo {
  const first = gps[0];
  return {
    v: 1,
    station,
    center: first ? { lat: first.lat, lon: first.lon } : null,
    status,
    computedAt: now,
    runs: [],
    lifts: gps.length ? liftRides(gps).map(([start, end]) => ({ start, end, name: null, kind: null })) : [],
    metersByColor: emptyByColor(),
    pisteKeys: [],
  };
}

/** Pistes et remontées de la journée. */
export function analyzeDay(gps: GpsPoint[], runs: Pick<RunAnalysis, 'index' | 'start' | 'end'>[], map: SkiMap, station: string | null, now: number): DayInfo {
  if (!map.pistes.length && !map.lifts.length) return dayWithoutMap(gps, station, 'no-pistes', now);
  const proj = projector(map.center.lat, map.center.lon);
  const gs = groups(map.pistes, proj);
  const liftShapes = map.lifts.map((lift) => ({ lift, shape: shape(lift.line, proj) }));
  const between = (a: number, b: number) => gps.slice(firstAtOrAfter(gps, a), firstAtOrAfter(gps, b + 1e-6));

  const dayRuns: DayRun[] = runs.map((r) => {
    const segments = matchRun(between(r.start, r.end), gs, proj);
    const main = segments.filter((s) => s.key).reduce<DaySegment | null>((b, s) => (!b || s.distanceM > b.distanceM ? s : b), null);
    return { run: r.index, start: r.start, end: r.end, segments, key: main?.key ?? null, name: main?.name ?? null, color: main?.color ?? 'inconnue' };
  });

  const lifts: DayLift[] = liftRides(gps).map(([start, end]) => {
    const l = matchLift(between(start, end), liftShapes, proj);
    return { start, end, name: l?.name ?? null, kind: l?.kind ?? null };
  });

  const metersByColor = emptyByColor();
  const keys = new Set<string>();
  for (const r of dayRuns)
    for (const s of r.segments) {
      metersByColor[s.color] += s.distanceM;
      if (s.key) keys.add(s.key);
    }
  const first = gps[0];
  return {
    v: 1,
    station,
    center: first ? { lat: first.lat, lon: first.lon } : null,
    status: 'ok',
    computedAt: now,
    runs: dayRuns,
    lifts,
    metersByColor,
    pisteKeys: [...keys],
  };
}

/** Pistes faites pour la première fois de la saison (absentes des sorties précédentes). */
export function newPistes(day: DayInfo, earlier: (DayInfo | undefined)[]): Set<string> {
  const seen = new Set<string>();
  for (const d of earlier) for (const k of d?.pisteKeys ?? []) seen.add(k);
  return new Set(day.pisteKeys.filter((k) => !seen.has(k)));
}

/** Nom affiché d'une descente : « Cucumelle », « Cucumelle → Aiglière », ou null. */
export function runLabel(r: DayRun): string | null {
  const names: string[] = [];
  for (const s of r.segments) if (s.name && s.distanceM >= 150 && names[names.length - 1] !== s.name) names.push(s.name);
  if (!names.length) return r.name;
  return names.length > 2 ? `${names[0]} → … → ${names[names.length - 1]}` : names.join(' → ');
}
