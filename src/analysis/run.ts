import { GpsPoint, MotionSample, RunAnalysis, Turn } from './types';
import { clamp, haversine, mean, smooth, std } from './math';
import { detectTurns, flatFraction, lateralSignal } from './turns';

const round = (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d;

/** Score carving sur 100 : angle (40 %), virages carvés (30 %), symétrie (15 %), régularité (15 %). */
export function carvingScore(r: Pick<RunAnalysis, 'edgeAvg' | 'carvedPct' | 'edgeLeft' | 'edgeRight' | 'rhythmCv' | 'turnCount'>): number {
  if (r.turnCount < 3) return 0;
  const edge = clamp((r.edgeAvg - 15) / (55 - 15), 0, 1);
  const carved = r.carvedPct / 100;
  const hi = Math.max(r.edgeLeft, r.edgeRight);
  const symmetry = hi > 0 ? 1 - Math.abs(r.edgeLeft - r.edgeRight) / hi : 0;
  const regularity = clamp(1 - r.rhythmCv / 0.6, 0, 1);
  return Math.round(100 * (0.4 * edge + 0.3 * carved + 0.15 * symmetry + 0.15 * regularity));
}

function jumps(samples: MotionSample[]): { count: number; maxAir: number } {
  // En l'air, la chaussure est en chute libre : l'accélération totale mesurée tombe près de 0 g.
  const total = samples.map((s) => Math.hypot(s.ax + s.gx, s.ay + s.gy, s.az + s.gz));
  const sm = smooth(total, 2);
  let count = 0;
  let maxAir = 0;
  let start: number | null = null;
  for (let i = 0; i < sm.length; i++) {
    if (sm[i] < 0.35) {
      if (start == null) start = samples[i].t;
    } else if (start != null) {
      const air = samples[i].t - start;
      if (air >= 0.25) {
        count++;
        maxAir = Math.max(maxAir, air);
      }
      start = null;
    }
  }
  return { count, maxAir };
}

function gpsStats(gps: GpsPoint[]) {
  let dist = 0;
  const speeds: number[] = [];
  for (let i = 1; i < gps.length; i++) {
    const d = haversine(gps[i - 1].lat, gps[i - 1].lon, gps[i].lat, gps[i].lon);
    dist += d;
    const dt = gps[i].t - gps[i - 1].t;
    const s = gps[i].speed != null && gps[i].speed! >= 0 ? gps[i].speed! : dt > 0 ? d / dt : 0;
    speeds.push(s);
  }
  const alts = gps.map((p) => p.alt).filter((a): a is number => a != null);
  const smoothAlts = smooth(alts, 3);
  const drop = smoothAlts.length ? Math.max(...smoothAlts) - Math.min(...smoothAlts) : 0;
  const dur = gps.length > 1 ? gps[gps.length - 1].t - gps[0].t : 0;
  return {
    distanceKm: dist / 1000,
    speedMaxKmh: speeds.length ? Math.max(...smooth(speeds, 1)) * 3.6 : 0,
    speedAvgKmh: dur > 0 ? (dist / dur) * 3.6 : 0,
    dropM: drop,
  };
}

const sideName = (s: 'left' | 'right') => (s === 'left' ? 'gauche' : 'droite');

export function buildAdvice(r: RunAnalysis): string[] {
  const out: { weight: number; text: string }[] = [];
  if (r.turnCount < 3) return ['Pas assez de virages détectés sur cette descente pour te conseiller.'];
  const gap = r.edgeRight - r.edgeLeft;
  if (Math.abs(gap) >= 5) {
    const weak = gap > 0 ? 'left' : 'right';
    const skidded = r.turns.filter((t) => !t.carved && t.side === weak).map((t) => t.index + 1);
    const list = skidded.length ? ` (virages ${skidded.slice(0, 4).join(', ')})` : '';
    out.push({
      weight: Math.abs(gap),
      text: `Tes virages à ${sideName(weak)} prennent ${Math.round(Math.abs(gap))}° de carre de moins${list}. Au moment de la bascule, incline franchement chevilles et genoux vers l'intérieur du virage.`,
    });
  }
  if (r.carvedPct < 60) {
    out.push({
      weight: (60 - r.carvedPct) / 2,
      text: `${100 - Math.round(r.carvedPct)} % de tes virages dérapent. Ne pivote pas les skis : mets-les sur la carre, puis laisse-les tourner en appuyant progressivement sur le ski extérieur.`,
    });
  }
  if (r.edgeAvg < 32) {
    out.push({
      weight: 32 - r.edgeAvg,
      text: `Ton angle de carre moyen est de ${Math.round(r.edgeAvg)}°. Sur une piste large, ose prendre plus d'angle en éloignant les hanches des skis.`,
    });
  }
  const third = Math.floor(r.turns.length / 3);
  if (third >= 3) {
    const pct = (ts: Turn[]) => (100 * ts.filter((t) => t.carved).length) / ts.length;
    const first = pct(r.turns.slice(0, third));
    const last = pct(r.turns.slice(-third));
    if (first - last >= 25) {
      out.push({
        weight: (first - last) / 3,
        text: `Fin de piste : tes derniers virages dérapent beaucoup plus que les premiers. La fatigue arrive, fais une pause ou raccourcis la descente.`,
      });
    }
  }
  if (r.rhythmCv > 0.35) {
    out.push({
      weight: r.rhythmCv * 20,
      text: `Ton rythme est irrégulier. Choisis un repère (un piquet, un arbre) et enchaîne des virages de même taille.`,
    });
  }
  if (!out.length) out.push({ weight: 0, text: 'Belle descente, régulière et équilibrée. Prochain défi : prendre quelques degrés de carre en plus.' });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 2).map((a) => a.text);
}

export function analyzeRun(index: number, motionAll: MotionSample[], gpsAll: GpsPoint[], start: number, end: number): RunAnalysis {
  const motion = motionAll.filter((s) => s.t >= start && s.t <= end);
  const gps = gpsAll.filter((p) => p.t >= start - 2 && p.t <= end + 2);
  const g = gpsStats(gps.filter((p) => p.t >= start && p.t <= end));
  const durationS = end - start;
  const lat = lateralSignal(motion);
  const turns = lat ? detectTurns(lat, gps) : [];
  const left = turns.filter((t) => t.side === 'left');
  const right = turns.filter((t) => t.side === 'right');
  const durations = turns.map((t) => t.end - t.start);
  const j = jumps(motion);
  const base = {
    index,
    start,
    end,
    durationS,
    turns,
    turnCount: turns.length,
    edgeAvg: round(mean(turns.map((t) => t.edge)), 1),
    edgeMax: round(turns.length ? Math.max(...turns.map((t) => t.edge)) : 0, 1),
    carvedPct: turns.length ? round((100 * turns.filter((t) => t.carved).length) / turns.length) : 0,
    edgeLeft: round(mean(left.map((t) => t.edge)), 1),
    edgeRight: round(mean(right.map((t) => t.edge)), 1),
    rhythm: durationS > 0 ? round((turns.length / durationS) * 60, 1) : 0,
    rhythmCv: durations.length > 2 ? round(std(durations) / mean(durations), 2) : 0,
    fluidity: lat ? round(10 * clamp(1 - flatFraction(lat) / 0.45, 0, 1), 1) : 0,
    jumps: j.count,
    maxAirtimeS: round(j.maxAir, 2),
    speedMaxKmh: round(g.speedMaxKmh),
    speedAvgKmh: round(g.speedAvgKmh),
    distanceKm: round(g.distanceKm, 2),
    dropM: round(g.dropM),
    score: 0,
    advice: [] as string[],
    missingMotion: motion.length < Math.max(50, durationS * 5),
  };
  const r: RunAnalysis = { ...base, score: carvingScore(base) };
  r.advice = r.missingMotion ? ["L'AirPod n'a presque rien envoyé pendant cette descente. Vérifie qu'il est bien connecté avant de partir."] : buildAdvice(r);
  return r;
}
