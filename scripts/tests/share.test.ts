import { runShareText } from '../../src/shareText';
import { RunAnalysis } from '../../src/analysis/types';
import { assert, eq, suite, test } from './harness';

suite('partage d’une descente');

const run = (over: Partial<RunAnalysis> = {}): RunAnalysis => ({
  index: 0, start: Date.parse('2026-12-20T10:00:00Z') / 1000, end: 0, durationS: 95, turns: [], turnCount: 24, edgeAvg: 40, edgeMax: 52,
  carvedPct: 71, edgeLeft: 36.4, edgeRight: 43.6, rhythm: 15, rhythmCv: 0.2, fluidity: 7, jumps: 0, maxAirtimeS: 0,
  speedMaxKmh: 58.6, speedAvgKmh: 30, distanceKm: 1.2, dropM: 250, score: 68, advice: ['Garde les mains devant toi.'], missingMotion: false,
  ...over,
});

test('contient score, carre G/D, % carvé, vitesse max et conseil', () => {
  const t = runShareText(run(), 'Tignes', 3);
  const lines = t.split('\n');
  eq(lines[0], 'Ski Carving · Descente 3 · Tignes, 20 déc.', 'titre');
  assert(t.includes('Score carving : 68/100'), 'score');
  assert(t.includes('Carre gauche 36° · droite 44°'), 'carre');
  assert(t.includes('Virages carvés : 71 % (24 virages)'), 'carvé');
  assert(t.includes('Vitesse max : 59 km/h · durée 1:35'), 'vitesse');
  assert(t.includes('Conseil : Garde les mains devant toi.'), 'conseil');
});

test('sans lieu, sans virage ni conseil : pas de ligne vide ni « undefined »', () => {
  const t = runShareText(run({ turnCount: 0, advice: [] }), null, 1);
  assert(!t.includes('undefined') && !t.includes('null'), 'pas de valeur manquante affichée');
  assert(!t.includes('Carre'), 'pas de carre sans virage');
  assert(!t.includes('Conseil'), 'pas de conseil vide');
});
