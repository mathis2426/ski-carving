import { buildAdvice, carvingScore } from '../../src/analysis/run';
import { LEVELS, levelOf, summarize } from '../../src/analysis/session';
import { RunAnalysis, SessionSummary, Turn } from '../../src/analysis/types';
import { allFinite, assert, between, eq, suite, test } from './harness';
import { rng } from './sim';

suite('score, niveaux, conseils');

const base = { edgeAvg: 40, carvedPct: 80, edgeLeft: 40, edgeRight: 40, rhythmCv: 0.1, turnCount: 20 };

test('score borné entre 0 et 100, 0 sous 3 virages', () => {
  const r = rng(1);
  for (let i = 0; i < 2000; i++) {
    const s = carvingScore({ edgeAvg: r.range(0, 80), carvedPct: r.range(0, 100), edgeLeft: r.range(0, 80), edgeRight: r.range(0, 80), rhythmCv: r.range(0, 2), turnCount: Math.floor(r.range(0, 60)) });
    assert(Number.isInteger(s) && s >= 0 && s <= 100, `score ${s}`);
  }
  eq(carvingScore({ ...base, turnCount: 2 }), 0, '2 virages');
  eq(carvingScore({ edgeAvg: 55, carvedPct: 100, edgeLeft: 55, edgeRight: 55, rhythmCv: 0, turnCount: 10 }), 100, 'parfait');
  eq(carvingScore({ edgeAvg: 0, carvedPct: 0, edgeLeft: 0, edgeRight: 0, rhythmCv: 1, turnCount: 10 }), 0, 'nul');
});

test('score croissant avec l\'angle, le % carvé, la symétrie et la régularité', () => {
  const s0 = carvingScore(base);
  assert(carvingScore({ ...base, edgeAvg: 50 }) > s0, 'plus d\'angle');
  assert(carvingScore({ ...base, carvedPct: 95 }) > s0, 'plus de carvé');
  assert(carvingScore({ ...base, edgeLeft: 30, edgeRight: 50 }) < s0, 'asymétrie');
  assert(carvingScore({ ...base, rhythmCv: 0.5 }) < s0, 'irrégularité');
});

const turn = (i: number, side: 'left' | 'right', edge: number, carved: boolean): Turn => ({ index: i, side, start: i * 2, end: i * 2 + 1.6, edge, heading: 40, carveRatio: carved ? 1 : 0.3, carved });

function fakeRun(turns: Turn[], over: Partial<RunAnalysis> = {}): RunAnalysis {
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const left = turns.filter((t) => t.side === 'left');
  const right = turns.filter((t) => t.side === 'right');
  const r: RunAnalysis = {
    index: 0, start: 0, end: 100, durationS: 100, turns, turnCount: turns.length,
    edgeAvg: mean(turns.map((t) => t.edge)), edgeMax: Math.max(0, ...turns.map((t) => t.edge)),
    carvedPct: turns.length ? (100 * turns.filter((t) => t.carved).length) / turns.length : 0,
    edgeLeft: mean(left.map((t) => t.edge)), edgeRight: mean(right.map((t) => t.edge)),
    rhythm: 30, rhythmCv: 0.1, fluidity: 8, jumps: 0, maxAirtimeS: 0, speedMaxKmh: 50, speedAvgKmh: 30, distanceKm: 1, dropM: 300,
    score: 0, advice: [], missingMotion: false, ...over,
  };
  r.score = carvingScore(r);
  return r;
}

test('conseil côté faible : le bon côté et les bons numéros de virages', () => {
  const turns = Array.from({ length: 20 }, (_, i) => (i % 2 ? turn(i, 'right', 45, true) : turn(i, 'left', 30, i !== 4 && i !== 8)));
  const adv = buildAdvice(fakeRun(turns));
  assert(adv.length >= 1 && adv.length <= 2, 'un ou deux conseils');
  assert(adv[0].includes('à gauche') && adv[0].includes('15°') && adv[0].includes('virages 5, 9'), adv[0]);
  const mirrored = turns.map((t) => ({ ...t, side: t.side === 'left' ? ('right' as const) : ('left' as const) }));
  assert(buildAdvice(fakeRun(mirrored))[0].includes('à droite'), 'symétrique');
});

test('conseil fatigue quand la fin de descente dérape', () => {
  const turns = Array.from({ length: 30 }, (_, i) => turn(i, i % 2 ? 'right' : 'left', 42, i < 20));
  const adv = buildAdvice(fakeRun(turns));
  assert(adv.some((a) => a.includes('Fin de piste')), adv.join(' | '));
});

test('belle descente : conseil positif, au plus 2 conseils toujours', () => {
  const turns = Array.from({ length: 20 }, (_, i) => turn(i, i % 2 ? 'right' : 'left', 45, true));
  eq(buildAdvice(fakeRun(turns)).length, 1, 'un conseil');
  assert(buildAdvice(fakeRun(turns))[0].startsWith('Belle descente'), 'positif');
  const r = rng(4);
  for (let k = 0; k < 300; k++) {
    const ts = Array.from({ length: 3 + Math.floor(r.range(0, 40)) }, (_, i) => turn(i, i % 2 ? 'right' : 'left', r.range(10, 60), r.next() > 0.5));
    const adv = buildAdvice(fakeRun(ts, { rhythmCv: r.range(0, 1) }));
    assert(adv.length >= 1 && adv.length <= 2, `${adv.length} conseils`);
    assert(adv.every((a) => !a.includes('NaN') && !a.includes('undefined')), adv.join(' | '));
  }
});

const session = (score: number, startedAt: number): SessionSummary => ({ id: String(startedAt), startedAt, endedAt: startedAt + 1, place: null, runs: [], score, turnCount: 0, carvedPct: 0, edgeAvg: 0, edgeGap: 0, speedMaxKmh: 0, dropM: 0 });

test('niveaux : bornes, moyenne des 3 dernières, sorties sans score ignorées', () => {
  eq(levelOf([]).level.name, 'Verte', 'aucune sortie');
  eq(levelOf([]).average, 0, 'moyenne vide');
  eq(levelOf([session(39, 1)]).level.name, 'Verte', '39');
  eq(levelOf([session(40, 1)]).level.name, 'Bleue', '40');
  eq(levelOf([session(60, 1)]).level.name, 'Rouge', '60');
  eq(levelOf([session(80, 1)]).level.name, 'Noire', '80');
  eq(levelOf([session(100, 1)]).level.name, 'Noire', '100');
  eq(levelOf([session(100, 1)]).next, null, 'pas de niveau au-dessus de noire');
  eq(levelOf([session(50, 1)]).next?.name, 'Bleue'.replace('Bleue', 'Rouge'), 'suivant de bleue');
  // Les 3 plus récentes, peu importe l'ordre fourni.
  eq(levelOf([session(90, 4), session(10, 1), session(90, 3), session(0, 5), session(90, 2)]).average, 90, '3 dernières notées');
  for (let i = 1; i < LEVELS.length; i++) eq(LEVELS[i].min, LEVELS[i - 1].max, 'niveaux contigus');
});

test('résumé de journée : sans descente, avec descentes non notées', () => {
  const empty = summarize('x', 0, 1, null, []);
  allFinite(empty, 'journée vide');
  eq([empty.score, empty.turnCount, empty.speedMaxKmh, empty.dropM], [0, 0, 0, 0], 'journée vide');
  const good = fakeRun(Array.from({ length: 10 }, (_, i) => turn(i, i % 2 ? 'right' : 'left', 40, true)));
  const missing = fakeRun([], { missingMotion: true, speedMaxKmh: 70, dropM: 200 });
  const s = summarize('x', 0, 1, null, [good, missing]);
  eq(s.score, good.score, 'score = moyenne des descentes notées seulement');
  eq(s.speedMaxKmh, 70, 'vitesse max sur toutes les descentes');
  eq(s.dropM, 500, 'dénivelé cumulé');
  between(s.edgeGap, 0, 0, 'écart G/D');
});
