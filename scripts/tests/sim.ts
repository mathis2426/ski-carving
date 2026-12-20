/**
 * Simulateur réaliste d'une journée de ski : AirPod fixé n'importe comment sur la chaussure,
 * bruit capteur, virages de rythme et de rayon variables, arrêts, télésièges, GPS 1 Hz.
 *
 * Repère monde : x est, y nord, z haut. Repère chaussure : x avant, y gauche, z haut.
 * Pencher à droite = rotation positive autour de l'axe avant ; tourner à droite = lacet négatif.
 */
import { GpsPoint, MotionSample, Side } from '../../src/analysis/types';

export type M = number[][];
export const mul = (a: M, b: M): M => a.map((r) => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
export const tr = (a: M): M => a[0].map((_, j) => a.map((r) => r[j]));
export const mv = (a: M, v: number[]) => a.map((r) => r.reduce((s, x, k) => s + x * v[k], 0));
export const Rx = (a: number): M => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
export const Ry = (a: number): M => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
export const Rz = (a: number): M => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
export const rad = (d: number) => (d * Math.PI) / 180;
export const I3: M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** Générateur pseudo-aléatoire reproductible. */
export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return {
    next,
    range: (lo: number, hi: number) => lo + (hi - lo) * next(),
    /** Bruit gaussien d'écart-type sigma */
    gauss: (sigma: number) => {
      const u = Math.max(1e-12, next());
      return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
    },
  };
}
export type Rng = ReturnType<typeof rng>;

/** Orientation de fixation aléatoire uniforme (quaternion de Shoemake). */
export function randomMount(r: Rng): M {
  const u1 = r.next();
  const u2 = r.next() * 2 * Math.PI;
  const u3 = r.next() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  const [x, y, z, w] = [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}

export type TurnSpec = { side: Side; edge: number; dur: number; skid?: boolean };
export type Truth = { start: number; end: number; turns: TurnSpec[] };

export type SimOptions = {
  mount: M;
  r: Rng;
  hz?: number;
  /** Écart-type du bruit sur la gravité (g) et le gyroscope (rad/s) */
  gNoise?: number;
  wNoise?: number;
  /** Fraction d'échantillons perdus */
  drop?: number;
  /** Inclinaison avant de la chaussure (degrés) */
  pitch?: number;
};

export class Day {
  motion: MotionSample[] = [];
  gps: GpsPoint[] = [];
  runs: Truth[] = [];
  t: number;
  lat = 45.3;
  lon = 6.6;
  alt: number | null = 1800;
  private nextGps: number;
  private nextMotion: number;
  /** Mettre à false pour simuler un AirPod absent */
  motionOn = true;
  /** Mettre à false pour simuler un GPS sans altitude */
  altOn = true;
  /** Probabilité qu'un point GPS n'ait pas d'altitude */
  altMissing = 0;
  /** Vitesse GPS absente (null) */
  speedOn = true;

  constructor(public o: SimOptions, t0 = 1_766_000_000) {
    this.t = t0;
    this.nextGps = t0;
    this.nextMotion = t0;
  }

  private hz() {
    return this.o.hz ?? 25;
  }

  /** Échantillon de l'AirPod pour une posture de chaussure donnée. */
  private sample(t: number, yaw: number, edge: number, yawRate: number, edgeRate: number, accSigma = 0.05) {
    const r = this.o.r;
    if (!this.motionOn || r.next() < (this.o.drop ?? 0)) return;
    const boot = mul(Rz(yaw), mul(Rx(edge), Ry(rad(this.o.pitch ?? 12))));
    const R = mul(boot, this.o.mount);
    const Rt = tr(R);
    const g = mv(Rt, [0, 0, -1]);
    const fwd = mv(Rz(yaw), [1, 0, 0]);
    const wWorld = [fwd[0] * edgeRate, fwd[1] * edgeRate, yawRate];
    const w = mv(Rt, wWorld);
    const gn = this.o.gNoise ?? 0.02;
    const wn = this.o.wNoise ?? 0.15;
    const gx = g[0] + r.gauss(gn);
    const gy = g[1] + r.gauss(gn);
    const gz = g[2] + r.gauss(gn);
    const n = Math.hypot(gx, gy, gz);
    this.motion.push({
      t,
      gx: gx / n,
      gy: gy / n,
      gz: gz / n,
      rx: w[0] + r.gauss(wn),
      ry: w[1] + r.gauss(wn),
      rz: w[2] + r.gauss(wn),
      ax: r.gauss(accSigma),
      ay: r.gauss(accSigma),
      az: r.gauss(accSigma),
    });
  }

  /** Avance d'un pas de temps : GPS à 1 Hz, capteur à `hz` (avec un peu de gigue). */
  private step(
    dt: number,
    pose: { yaw: number; edge: number; yawRate: number; edgeRate: number },
    move: { speed: number; vz: number; bearing: number },
    accSigma?: number,
  ) {
    const end = this.t + dt;
    while (this.nextMotion < end) {
      this.sample(this.nextMotion, pose.yaw, pose.edge, pose.yawRate, pose.edgeRate, accSigma);
      this.nextMotion += (1 / this.hz()) * (1 + this.o.r.gauss(0.03));
    }
    const d = move.speed * dt;
    this.lat += (d * Math.cos(move.bearing)) / 111320;
    this.lon += (d * Math.sin(move.bearing)) / (111320 * Math.cos(rad(this.lat)));
    if (this.alt != null) this.alt += move.vz * dt;
    this.t = end;
    if (this.t >= this.nextGps) {
      this.nextGps += 1;
      const r = this.o.r;
      const altKnown = this.altOn && r.next() >= this.altMissing;
      this.gps.push({
        t: this.t,
        lat: this.lat + this.wander()[0] / 111320,
        lon: this.lon + this.wander()[1] / (111320 * Math.cos(rad(this.lat))),
        alt: altKnown && this.alt != null ? this.alt + r.gauss(1.5) : null,
        speed: this.speedOn ? Math.max(0, move.speed + r.gauss(0.3)) : null,
        acc: 5,
      });
    }
  }

  private yaw = 0;
  private noiseN = 0;
  private noiseE = 0;
  private noiseT = -1;
  /** Erreur de position GPS (m) : dérive lente, comme le filtre de l'iPhone. */
  private wander(): [number, number] {
    if (this.noiseT !== this.t) {
      this.noiseT = this.t;
      this.noiseN = 0.9 * this.noiseN + this.o.r.gauss(0.6);
      this.noiseE = 0.9 * this.noiseE + this.o.r.gauss(0.6);
    }
    return [this.noiseN, this.noiseE];
  }

  /** Arrêt (debout, skis à plat, petits mouvements). */
  stand(seconds: number) {
    const dt = 0.02;
    for (let s = 0; s < seconds; s += dt) {
      const fidget = rad(2) * Math.sin(this.t * 0.7);
      this.step(dt, { yaw: this.yaw, edge: fidget, yawRate: 0, edgeRate: rad(2) * 0.7 * Math.cos(this.t * 0.7) }, { speed: 0, vz: 0, bearing: 0 }, 0.01);
    }
  }

  /** Télésiège : on monte, la chaussure pend et se balance doucement. */
  lift(seconds: number, vz = 1.0) {
    const dt = 0.02;
    for (let s = 0; s < seconds; s += dt) {
      const sway = rad(8) * Math.sin(this.t * 0.4);
      this.step(dt, { yaw: this.yaw + rad(5) * Math.sin(this.t * 0.3), edge: sway, yawRate: rad(5) * 0.3 * Math.cos(this.t * 0.3), edgeRate: rad(8) * 0.4 * Math.cos(this.t * 0.4) }, { speed: 3, vz, bearing: 0 }, 0.02);
    }
  }

  /**
   * Descente : enchaîne les virages. Carvé : la chaussure tourne de g·tan(carre)/v.
   * Dérapé : elle pivote `pivot` fois plus vite que ça.
   * `stops` : arrêts au milieu de la descente, après le virage d'indice donné.
   */
  descend(turns: TurnSpec[], opts: { speed?: number; slope?: number; stops?: { after: number; seconds: number }[]; pivot?: number } = {}) {
    const v = opts.speed ?? 12;
    const vz = -v * Math.tan(rad(opts.slope ?? 17));
    const pivot = opts.pivot ?? 2.5;
    const dt = 0.01;
    const start = this.t;
    turns.forEach((turn, k) => {
      const sign = turn.side === 'right' ? 1 : -1;
      for (let s = 0; s < turn.dur; s += dt) {
        const ph = s / turn.dur;
        const e = rad(turn.edge) * Math.sin(Math.PI * ph);
        const eRate = rad(turn.edge) * Math.cos(Math.PI * ph) * (Math.PI / turn.dur) * sign;
        const carveRate = (9.81 * Math.tan(e)) / v;
        const yawRate = -sign * carveRate * (turn.skid ? pivot : 1);
        this.yaw += yawRate * dt;
        this.step(dt, { yaw: this.yaw, edge: sign * e, yawRate, edgeRate: eRate }, { speed: v, vz, bearing: Math.PI });
      }
      for (const st of opts.stops ?? []) {
        if (st.after === k) {
          for (let s = 0; s < 3; s += dt) this.step(dt, { yaw: this.yaw, edge: 0, yawRate: 0, edgeRate: 0 }, { speed: v * (1 - s / 3), vz: vz * (1 - s / 3), bearing: Math.PI });
          this.stand(st.seconds);
          for (let s = 0; s < 3; s += dt) this.step(dt, { yaw: this.yaw, edge: 0, yawRate: 0, edgeRate: 0 }, { speed: (v * s) / 3, vz: (vz * s) / 3, bearing: Math.PI });
        }
      }
    });
    this.runs.push({ start, end: this.t, turns });
  }
}

/** Liste de virages alternés. */
export function alternating(n: number, f: (k: number, side: Side) => Omit<TurnSpec, 'side'>, firstSide: Side = 'left'): TurnSpec[] {
  return Array.from({ length: n }, (_, k) => {
    const side: Side = (k % 2 === 0) === (firstSide === 'left') ? 'left' : 'right';
    return { side, ...f(k, side) };
  });
}
