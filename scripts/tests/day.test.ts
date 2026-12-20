import { analyzeSession } from '../../src/analysis/session';
import { classify, currentActivity, findRuns } from '../../src/analysis/segmentation';
import { allFinite, assert, between, eq, suite, test } from './harness';
import { Day, alternating, randomMount, rng } from './sim';

suite('journée et segmentation');

const mk = (seed: number) => {
  const r = rng(seed);
  return new Day({ mount: randomMount(r), r });
};
const turns40 = () => alternating(40, (_, side) => ({ edge: side === 'right' ? 44 : 38, dur: 1.6 }));

/** Chaque vraie descente doit correspondre à une descente détectée qui la recouvre presque entièrement. */
function matchRuns(found: [number, number][], d: Day, what: string) {
  eq(found.length, d.runs.length, `${what} : nombre de descentes`);
  d.runs.forEach((truth, i) => {
    const [a, b] = found[i];
    const overlap = Math.min(b, truth.end) - Math.max(a, truth.start);
    assert(overlap >= 0.85 * (truth.end - truth.start), `${what} : descente ${i + 1} mal découpée (${(a - truth.start).toFixed(0)} s / ${(b - truth.end).toFixed(0)} s)`);
  });
}

test('journée : 4 descentes et 3 télésièges, orientation aléatoire', () => {
  const d = mk(2024);
  const r = d.o.r;
  d.stand(120);
  for (let k = 0; k < 4; k++) {
    d.descend(alternating(30 + k * 5, (_, side) => ({ edge: side === 'right' ? 42 : 34, dur: r.range(1.3, 2) })), { speed: r.range(10, 16) });
    d.stand(60);
    if (k < 3) {
      d.lift(r.range(240, 420));
      d.stand(60);
    }
  }
  const s = analyzeSession('jour', d.gps[0].t, d.t, 'Test', d.motion, d.gps);
  matchRuns(s.runs.map((x) => [x.start, x.end]), d, 'journée');
  s.runs.forEach((run, i) => {
    between(run.turnCount, d.runs[i].turns.length - 3, d.runs[i].turns.length + 1, `descente ${i + 1} : virages`);
    assert(run.edgeLeft < run.edgeRight, `descente ${i + 1} : gauche plus faible`);
    assert(!run.missingMotion, `descente ${i + 1} : données AirPod présentes`);
    between(run.score, 30, 100, `descente ${i + 1} : score`);
    between(run.dropM, 80, 1000, `descente ${i + 1} : dénivelé`);
  });
  eq(s.turnCount, s.runs.reduce((a, x) => a + x.turnCount, 0), 'total des virages');
  between(s.edgeGap, 4, 12, 'écart gauche / droite');
  allFinite(s, 'résumé');
  // Sur le télésiège, l'activité en direct doit être « lift ».
  const liftPoint = d.gps.findIndex((p) => p.t > d.runs[0].end + 60 + 120);
  eq(currentActivity(d.gps.slice(0, liftPoint)), 'lift', 'activité sur le télésiège');
  const runPoint = d.gps.findIndex((p) => p.t > d.runs[1].start + 30);
  eq(currentActivity(d.gps.slice(0, runPoint)), 'descent', 'activité en descente');
});

test('arrêt court (5 s) au milieu : une seule descente', () => {
  const d = mk(3);
  d.stand(60);
  d.descend(turns40(), { stops: [{ after: 19, seconds: 5 }] });
  d.stand(60);
  const found = findRuns(d.gps);
  matchRuns(found, d, 'arrêt 5 s');
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  between(s.runs[0].turnCount, 38, 40, 'virages');
});

test('long arrêt (2 min) au milieu : deux descentes, pas de virage inventé', () => {
  const d = mk(4);
  d.stand(60);
  d.descend(turns40(), { stops: [{ after: 19, seconds: 120 }] });
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 2, 'descentes');
  between(s.turnCount, 37, 40, 'virages au total');
});

test('arrêt au milieu ne fausse pas la détection des virages (référence « à plat »)', () => {
  const d = mk(5);
  d.stand(60);
  d.descend(turns40(), { stops: [{ after: 9, seconds: 8 }, { after: 29, seconds: 8 }] });
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 1, 'descentes');
  between(s.runs[0].turnCount, 38, 40, 'virages');
  between(s.runs[0].edgeRight, 40, 48, 'carre droite');
});

test('descente sans données AirPod au milieu d\'une journée', () => {
  const d = mk(6);
  d.stand(60);
  d.descend(turns40());
  d.stand(60);
  d.lift(300);
  d.stand(30);
  d.motionOn = false;
  d.descend(turns40());
  d.motionOn = true;
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 2, 'descentes');
  assert(!s.runs[0].missingMotion, 'première descente : données présentes');
  assert(s.runs[1].missingMotion, 'deuxième descente : AirPod absent signalé');
  eq(s.runs[1].score, 0, 'pas de score sans AirPod');
  assert(s.runs[1].advice[0].includes('AirPod'), 'conseil AirPod');
  eq(s.score, s.runs[0].score, 'le score de la journée ignore la descente sans données');
  allFinite(s, 'résumé');
});

test('aucune donnée AirPod de la journée', () => {
  const d = mk(7);
  d.motionOn = false;
  d.stand(60);
  d.descend(turns40());
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 1, 'descente détectée par le GPS');
  eq(s.score, 0, 'score');
  allFinite(s, 'résumé');
});

test('GPS : altitude manquante sur 30 % des points', () => {
  const d = mk(8);
  d.altMissing = 0.3;
  d.stand(60);
  d.descend(turns40());
  d.stand(60);
  d.lift(300);
  d.stand(30);
  d.descend(turns40());
  d.stand(60);
  matchRuns(findRuns(d.gps), d, 'altitude partielle');
});

test('GPS sans aucune altitude : aucune descente, pas de crash', () => {
  const d = mk(9);
  d.altOn = false;
  d.stand(60);
  d.descend(turns40());
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 0, 'descentes');
  assert(classify(d.gps).every((a) => a === 'stop'), 'tout en arrêt');
  eq(currentActivity(d.gps), 'stop', 'activité');
  allFinite(s, 'résumé');
});

test('GPS sans vitesse (calculée depuis les positions)', () => {
  const d = mk(10);
  d.speedOn = false;
  d.stand(60);
  d.descend(turns40(), { speed: 12 });
  d.stand(60);
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  eq(s.runs.length, 1, 'descentes');
  between(s.runs[0].speedMaxKmh, 38, 52, 'vitesse max');
  between(s.runs[0].carvedPct, 90, 100, '% carvé');
});

test('descentes trop courtes (< 30 s) ignorées', () => {
  const d = mk(11);
  d.stand(60);
  d.descend(alternating(8, () => ({ edge: 40, dur: 1.6 })));
  d.stand(60);
  eq(findRuns(d.gps).length, 0, 'descentes');
});

test('cas limites : aucune donnée, un seul point', () => {
  eq(findRuns([]), [], 'vide');
  eq(currentActivity([]), 'stop', 'activité vide');
  const p = { t: 1, lat: 45, lon: 6, alt: 1000, speed: 0, acc: 5 };
  eq(findRuns([p]), [], 'un point');
  const s = analyzeSession('x', 0, 1, null, [], []);
  eq(s.runs.length, 0, 'aucune descente');
  allFinite(s, 'résumé vide');
});

test('performance : journée de 4 h (360 000 échantillons) analysée rapidement', () => {
  const d = mk(12);
  const r = d.o.r;
  d.stand(60);
  while (d.t - d.gps[0].t < 4 * 3600) {
    d.descend(alternating(60, () => ({ edge: r.range(30, 45), dur: r.range(1.2, 2.2) })), { speed: 13 });
    d.stand(30);
    d.lift(420);
    d.stand(60);
  }
  assert(d.motion.length > 340_000, `${d.motion.length} échantillons`);
  const t0 = Date.now();
  const s = analyzeSession('x', d.gps[0].t, d.t, null, d.motion, d.gps);
  const ms = Date.now() - t0;
  eq(s.runs.length, d.runs.length, 'descentes');
  assert(ms < 15000, `analyse en ${ms} ms`);
  // Rafraîchissement en direct (toutes les 250 ms) : doit rester très rapide même en fin de journée.
  const t1 = Date.now();
  for (let i = 0; i < 100; i++) currentActivity(d.gps);
  assert(Date.now() - t1 < 200, `currentActivity : ${(Date.now() - t1) / 100} ms par appel`);
});
