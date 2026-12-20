import { analyzeRun } from '../../src/analysis/run';
import { detectTurns, lateralSignal } from '../../src/analysis/turns';
import { RunAnalysis } from '../../src/analysis/types';
import { allFinite, assert, between, eq, near, suite, test } from './harness';
import { Day, I3, TurnSpec, alternating, randomMount, rng } from './sim';

suite('virages');

/** Simule une descente seule (avec un arrêt avant et après) et l'analyse sur ses vraies bornes. */
function simulate(seed: number, turns: (r: ReturnType<typeof rng>) => TurnSpec[], opts: Parameters<Day['descend']>[1] = {}, sim: Partial<Day['o']> = {}) {
  const r = rng(seed);
  const d = new Day({ mount: randomMount(r), r, ...sim });
  d.stand(10);
  const spec = turns(r);
  d.descend(spec, opts);
  d.stand(10);
  const truth = d.runs[0];
  const run = analyzeRun(0, d.motion, d.gps, truth.start - 3, truth.end + 3);
  return { run, spec, d };
}

function checkSides(run: RunAnalysis, spec: TurnSpec[], what: string) {
  // Les virages détectés doivent être dans le même ordre que les vrais, avec le bon côté.
  const n = Math.min(run.turns.length, spec.length);
  let wrong = 0;
  for (let i = 0; i < n; i++) if (run.turns[i].side !== spec[i].side) wrong++;
  assert(wrong === 0, `${what} : ${wrong} virage(s) du mauvais côté`);
}

test('20 orientations de fixation aléatoires : virages, côtés, angles, dérapés', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { run, spec } = simulate(seed * 7919, (r) =>
      alternating(30, (k, side) => ({ edge: side === 'right' ? 45 : 36, dur: r.range(1.2, 2.2), skid: k % 7 === 3 }), seed % 2 ? 'left' : 'right'),
    );
    const what = `graine ${seed}`;
    eq(run.turnCount, 30, `${what} : nombre de virages`);
    checkSides(run, spec, what);
    near(run.edgeRight, 45, 4, `${what} : carre droite`);
    near(run.edgeLeft, 36, 4, `${what} : carre gauche`);
    const skidTruth = spec.map((t, i) => (t.skid ? i : -1)).filter((i) => i >= 0);
    const skidGot = run.turns.filter((t) => !t.carved).map((t) => t.index);
    eq(skidGot, skidTruth, `${what} : virages dérapés`);
    allFinite(run, what);
  }
});

test('fixation alignée sur les axes de la chaussure (cas dégénéré)', () => {
  const r = rng(77);
  const d = new Day({ mount: I3, r, pitch: 0 });
  d.stand(5);
  const spec = alternating(20, (_, side) => ({ edge: side === 'right' ? 40 : 30, dur: 1.6 }));
  d.descend(spec);
  d.stand(5);
  const run = analyzeRun(0, d.motion, d.gps, d.runs[0].start, d.runs[0].end);
  eq(run.turnCount, 20, 'virages');
  checkSides(run, spec, 'axes alignés');
  near(run.edgeRight, 40, 4, 'carre droite');
});

test('bruit fort et échantillons perdus', () => {
  const { run, spec } = simulate(31, (r) => alternating(30, () => ({ edge: r.range(35, 45), dur: r.range(1.3, 2) })), {}, { gNoise: 0.04, wNoise: 0.35, drop: 0.08 });
  between(run.turnCount, 28, 32, 'virages');
  checkSides(run, spec, 'bruit fort');
  between(run.carvedPct, 85, 100, '% carvé');
});

test('rythme variable : courts puis longs', () => {
  const { run } = simulate(41, (r) => alternating(40, (k) => ({ edge: 40, dur: k < 20 ? r.range(0.9, 1.3) : r.range(2.2, 3.5) })));
  eq(run.turnCount, 40, 'virages');
  assert(run.rhythmCv > 0.3, `rythme irrégulier détecté (cv ${run.rhythmCv})`);
  assert(run.advice.some((a) => a.includes('rythme')), 'conseil sur le rythme');
});

test('rythme régulier : coefficient de variation faible', () => {
  const { run } = simulate(42, () => alternating(30, () => ({ edge: 40, dur: 1.6 })));
  assert(run.rhythmCv < 0.1, `cv ${run.rhythmCv}`);
  // 30 virages de 1,6 s, analysés sur la descente ± 3 s
  near(run.rhythm, (30 * 60) / (30 * 1.6 + 6), 2, 'virages par minute');
});

test('grands virages (4 à 6 s, 18 m/s)', () => {
  const { run, spec } = simulate(51, (r) => alternating(14, () => ({ edge: 38, dur: r.range(4, 6) })), { speed: 18 });
  eq(run.turnCount, 14, 'virages');
  checkSides(run, spec, 'grands virages');
  near(run.edgeAvg, 38, 4, 'carre moyenne');
  eq(run.carvedPct, 100, 'tous carvés');
});

test('virages dérapés à fort angle (pivot) détectés par la rotation', () => {
  const { run, spec } = simulate(61, () => alternating(20, (k) => ({ edge: 38, dur: 1.6, skid: k % 2 === 0 })));
  const skidGot = run.turns.filter((t) => !t.carved).map((t) => t.index);
  eq(skidGot, spec.map((t, i) => (t.skid ? i : -1)).filter((i) => i >= 0), 'dérapés');
  for (const t of run.turns.filter((x) => !x.carved)) assert(t.carveRatio != null && t.carveRatio < 0.6, `ratio ${t.carveRatio}`);
});

test('virages faibles (< 10°) ignorés, aucun virage inventé à plat', () => {
  const r = rng(71);
  const d = new Day({ mount: randomMount(r), r });
  d.stand(60);
  const run = analyzeRun(0, d.motion, d.gps, d.motion[0].t, d.t);
  eq(run.turnCount, 0, 'aucun virage à l\'arrêt');
  eq(run.score, 0, 'score nul');
  allFinite(run, 'arrêt');
});

test('trou de 20 s dans les données AirPod pendant la descente', () => {
  const { run, d } = simulate(81, () => alternating(40, () => ({ edge: 40, dur: 1.6 })));
  const t0 = d.runs[0].start + 30;
  const motion = d.motion.filter((m) => m.t < t0 || m.t > t0 + 20);
  const cut = analyzeRun(0, motion, d.gps, d.runs[0].start, d.runs[0].end);
  between(cut.turnCount, run.turnCount - 14, run.turnCount - 10, 'virages restants');
  // Le trou ne doit pas être compté comme une énorme rotation (virage dérapé).
  between(cut.carvedPct, 95, 100, '% carvé');
});

test('0, 1 et 2 virages : pas de NaN, score 0, conseil adapté', () => {
  for (const n of [0, 1, 2]) {
    const { run } = simulate(90 + n, () => alternating(n, () => ({ edge: 40, dur: 1.8 })));
    between(run.turnCount, 0, n, `${n} virage(s)`);
    eq(run.score, 0, `${n} virage(s) : score`);
    assert(run.advice.length === 1 && run.advice[0].includes('Pas assez'), `${n} virage(s) : conseil`);
    allFinite(run, `${n} virage(s)`);
  }
});

test('lateralSignal : null sous 50 échantillons, signal fini sinon', () => {
  const r = rng(5);
  const d = new Day({ mount: randomMount(r), r });
  d.stand(4);
  eq(lateralSignal(d.motion.slice(0, 49)), null, 'trop peu');
  const lat = lateralSignal(d.motion);
  assert(lat != null, 'signal');
  allFinite(lat, 'signal');
  eq(detectTurns(lat, []), [], 'aucun virage sans mouvement, même sans GPS');
});
