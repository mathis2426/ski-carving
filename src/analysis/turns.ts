import { GpsPoint, MotionSample, Side, Turn } from './types';
import { Vec3, basisPerpendicular, deg, dot, haversine, mean, principalAxis, smooth, unit } from './math';

/** Réglages de détection des virages. À ajuster après les tests sur les pistes. */
export const TURNS = {
  /** Lissage du signal d'inclinaison (s) */
  smoothS: 0.35,
  /** Inclinaison minimale (degrés) pour compter un virage */
  minEdge: 10,
  /** En dessous de cette inclinaison (degrés), le ski est considéré à plat : hors du virage */
  flatEdge: 3,
  /** Durée minimale d'un virage (s) */
  minDuration: 0.45,
  /** Angle de carre minimal (degrés) pour un virage carvé */
  carveEdge: 28,
  /** Rapport minimal rotation « carvée » attendue / rotation réelle de la chaussure */
  carveRatio: 0.6,
};

export type Lateral = {
  t: number[];
  /** Inclinaison latérale (degrés), positive vers la droite */
  angle: number[];
  /** Vitesse de lacet autour de la verticale (degrés/s), positive = vers la droite */
  yawRate: number[];
};

/**
 * Inclinaison latérale de la chaussure, indépendante de la façon dont l'AirPod est fixé.
 * On prend la posture moyenne de la descente comme référence « ski à plat », puis l'axe
 * sur lequel la gravité oscille le plus (gauche / droite à chaque virage) comme axe de roulis.
 */
export function lateralSignal(samples: MotionSample[]): Lateral | null {
  if (samples.length < 50) return null;
  const g: Vec3[] = samples.map((s) => unit([s.gx, s.gy, s.gz]));
  // Référence « ski à plat » : la posture aux moments où la chaussure ne pivote presque pas,
  // c'est-à-dire pendant les changements de carre entre deux virages.
  const yawAbs = samples.map((s, i) => Math.abs(dot([s.rx, s.ry, s.rz], g[i])));
  const cut = [...yawAbs].sort((a, b) => a - b)[Math.floor(yawAbs.length * 0.15)];
  const calm = g.filter((_, i) => yawAbs[i] <= cut);
  const ref = unit([mean(calm.map((v) => v[0])), mean(calm.map((v) => v[1])), mean(calm.map((v) => v[2]))]);
  const [e1, e2] = basisPerpendicular(ref);
  const px = g.map((v) => dot(v, e1));
  const py = g.map((v) => dot(v, e2));
  const [ux, uy] = principalAxis(px, py);
  const axis: Vec3 = unit([e1[0] * ux + e2[0] * uy, e1[1] * ux + e2[1] * uy, e1[2] * ux + e2[2] * uy]);

  const dts = samples.slice(1).map((s, i) => s.t - samples[i].t).filter((d) => d > 0 && d < 1);
  const dt = dts.length ? mean(dts) : 0.04;
  const half = Math.max(1, Math.round(TURNS.smoothS / dt / 2));

  let angle = g.map((v) => deg(Math.asin(Math.max(-1, Math.min(1, dot(v, axis))))));
  // La gravité pointe vers le sol : une rotation positive autour d'elle tourne vers la droite.
  let yawRate = samples.map((s, i) => deg(dot([s.rx, s.ry, s.rz], g[i])));
  angle = smooth(angle, half);
  yawRate = smooth(yawRate, half);

  // On oriente l'axe pour que « penché à droite » corresponde à « tourne à droite ».
  let c = 0;
  for (let i = 0; i < angle.length; i++) c += angle[i] * yawRate[i];
  if (c < 0) angle = angle.map((a) => -a);

  return { t: samples.map((s) => s.t), angle, yawRate };
}

/** Vitesse GPS (m/s) à l'instant t, interpolée. */
function speedAt(gps: GpsPoint[], t: number): number | null {
  if (gps.length < 2) return null;
  const sp = (p: GpsPoint, q: GpsPoint) => {
    if (q.speed != null && q.speed >= 0) return q.speed;
    const dt = q.t - p.t;
    return dt > 0 ? haversine(p.lat, p.lon, q.lat, q.lon) / dt : null;
  };
  let i = 1;
  while (i < gps.length - 1 && gps[i].t < t) i++;
  return sp(gps[i - 1], gps[i]);
}

export function detectTurns(lat: Lateral, gps: GpsPoint[]): Turn[] {
  const turns: Turn[] = [];
  const { t, angle, yawRate } = lat;
  let segStart = 0;
  const flush = (a: number, b: number) => {
    // Le temps passé à plat (arrêt, traversée) avant ou après le virage n'en fait pas partie :
    // sinon il allonge sa durée (rythme faussé) et fausse la vitesse utilisée pour le carvé.
    while (a < b && Math.abs(angle[a]) < TURNS.flatEdge) a++;
    while (b > a && Math.abs(angle[b]) < TURNS.flatEdge) b--;
    if (b - a < 2) return;
    const duration = t[b] - t[a];
    let peak = 0;
    for (let i = a; i <= b; i++) if (Math.abs(angle[i]) > Math.abs(peak)) peak = angle[i];
    if (duration < TURNS.minDuration || Math.abs(peak) < TURNS.minEdge) return;
    let heading = 0;
    let expected = 0;
    const v = Math.max(3, speedAt(gps, (t[a] + t[b]) / 2) ?? 10);
    for (let i = a + 1; i <= b; i++) {
      // Un trou dans les données (AirPod déconnecté) ne doit pas compter comme une rotation.
      const dti = Math.min(t[i] - t[i - 1], 0.2);
      heading += yawRate[i] * dti;
      // Virage carvé : la courbe suit l'inclinaison, rotation = g · tan(carre) / vitesse.
      expected += (9.81 * Math.tan((Math.min(Math.abs(angle[i]), 70) * Math.PI) / 180) / v) * dti;
    }
    const edge = Math.abs(peak);
    const actual = Math.abs(heading) * (Math.PI / 180);
    const carveRatio = actual > 0.05 ? Math.round((expected / actual) * 100) / 100 : null;
    const side: Side = peak > 0 ? 'right' : 'left';
    turns.push({
      index: turns.length,
      side,
      start: t[a],
      end: t[b],
      edge,
      heading: Math.abs(heading),
      carveRatio,
      carved: edge >= TURNS.carveEdge && (carveRatio == null || carveRatio >= TURNS.carveRatio),
    });
  };
  for (let i = 1; i < angle.length; i++) {
    if (Math.sign(angle[i]) !== Math.sign(angle[i - 1]) && angle[i] !== 0) {
      flush(segStart, i - 1);
      segStart = i;
    }
  }
  flush(segStart, angle.length - 1);
  return turns;
}

/** Temps passé presque à plat (|angle| < 5°) entre les virages, en fraction du temps total. */
export function flatFraction(lat: Lateral): number {
  if (!lat.angle.length) return 1;
  return lat.angle.filter((a) => Math.abs(a) < 5).length / lat.angle.length;
}
