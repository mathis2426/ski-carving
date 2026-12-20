import { GpsPoint } from '../../src/analysis/types';
import { colorOf, overpassError, overpassQuery, parseOverpass, pisteKey } from '../../src/pistes/osm';
import { analyzeDay, dayWithoutMap, matchRun, newPistes, projector, runLabel } from '../../src/pistes/match';
import { SkiMap } from '../../src/pistes/types';
import { assert, between, eq, suite, test } from './harness';
import { rng } from './sim';

suite('pistes OpenStreetMap');

// Petit domaine fictif autour de 45,0 N / 6,0 E (1 degré de latitude ≈ 110,5 km).
const LAT0 = 45.0;
const LON0 = 6.0;
const kx = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const ky = 110540;
/** Point à (x m vers l'est, y m vers le nord) du centre. */
const at = (x: number, y: number): { lat: number; lon: number } => ({ lat: LAT0 + y / ky, lon: LON0 + x / kx });
const geom = (pts: [number, number][]) => pts.map(([x, y]) => at(x, y));

/** Réponse Overpass : une rouge en deux morceaux (nom sur la relation), une bleue à 250 m, un télésiège. */
const overpass = {
  elements: [
    { type: 'way', id: 1, tags: { 'piste:type': 'downhill' }, geometry: geom([[0, 1500], [0, 750]]) },
    { type: 'way', id: 2, tags: { 'piste:type': 'downhill' }, geometry: geom([[0, 750], [0, 0]]) },
    { type: 'relation', id: 10, tags: { 'piste:type': 'downhill', 'piste:difficulty': 'intermediate', name: 'Cucumelle' }, members: [{ type: 'way', ref: 1 }, { type: 'way', ref: 2 }] },
    { type: 'way', id: 3, tags: { 'piste:type': 'downhill', 'piste:difficulty': 'easy', 'piste:name': 'Aiglière' }, geometry: geom([[250, 1500], [250, 0]]) },
    { type: 'way', id: 4, tags: { aerialway: 'chair_lift', name: 'TS du Bois' }, geometry: geom([[-150, 0], [-150, 1500]]) },
    { type: 'way', id: 5, tags: { aerialway: 'station' }, geometry: geom([[-150, 0], [-140, 0]]) },
    { type: 'way', id: 6, tags: { 'piste:type': 'nordic' }, geometry: geom([[900, 0], [900, 900]]) },
  ],
};
const map: SkiMap = parseOverpass(overpass, { lat: LAT0, lon: LON0 }, 9000, 0);

test('requête Overpass : pistes de ski alpin et remontées autour du point', () => {
  const q = overpassQuery(45.12345678, 6.5, 9000);
  assert(q.includes('"piste:type"="downhill"') && q.includes('"aerialway"'), 'filtres attendus');
  assert(q.includes('around:9000,45.12346,6.50000'), 'rayon et centre');
  assert(q.includes('out tags geom'), 'géométrie demandée');
});

test('couleurs à la française', () => {
  eq(colorOf({ 'piste:difficulty': 'novice' }), 'verte', 'novice');
  eq(colorOf({ 'piste:difficulty': 'easy' }), 'bleue', 'easy');
  eq(colorOf({ 'piste:difficulty': 'intermediate' }), 'rouge', 'intermediate');
  eq(colorOf({ 'piste:difficulty': 'advanced' }), 'noire', 'advanced');
  eq(colorOf({ 'piste:difficulty': 'easy', 'piste:colour': 'green' }), 'verte', 'la couleur explicite prime');
  eq(colorOf({}), 'inconnue', 'sans étiquette');
});

test('lecture : morceaux de relation, remontées, pistes nordiques ignorées', () => {
  eq(map.pistes.length, 3, 'nombre de pistes');
  eq(map.lifts.length, 1, 'les gares ne sont pas des remontées');
  const red = map.pistes.filter((p) => p.name === 'Cucumelle');
  eq(red.length, 2, 'les 2 morceaux héritent du nom de la relation');
  assert(red.every((p) => p.color === 'rouge'), 'et de sa couleur');
  eq(pisteKey(red[0]), pisteKey(red[1]), 'même clé pour les 2 morceaux');
  eq(map.lifts[0].name, 'TS du Bois', 'nom du télésiège');
});

test('réponse vide ou invalide : carte vide, sans erreur', () => {
  eq(parseOverpass(null, { lat: 0, lon: 0 }, 1, 0).pistes.length, 0, 'null');
  eq(parseOverpass({ elements: [{ type: 'way', id: 1, tags: { 'piste:type': 'downhill' } }] }, { lat: 0, lon: 0 }, 1, 0).pistes.length, 0, 'sans géométrie');
});

// ---------------------------------------------------------------- journée simulée
const r = rng(7);
type Leg = { x: (f: number) => number; y0: number; y1: number; alt0: number; alt1: number; dur: number };
function track(legs: Leg[], t0: number, noise = 6): GpsPoint[] {
  const out: GpsPoint[] = [];
  let t = t0;
  for (const leg of legs) {
    for (let i = 0; i < leg.dur; i++) {
      const f = i / leg.dur;
      const p = at(leg.x(f) + r.gauss(noise), leg.y0 + (leg.y1 - leg.y0) * f + r.gauss(noise));
      out.push({ t, lat: p.lat, lon: p.lon, alt: leg.alt0 + (leg.alt1 - leg.alt0) * f, speed: null, acc: 5 });
      t += 1;
    }
  }
  return out;
}
const T0 = 1_766_000_000;
// Télésiège (6 min), Cucumelle (2 min), télésiège, Cucumelle puis traversée vers l'Aiglière.
const gps = track(
  [
    { x: () => -150, y0: 0, y1: 1500, alt0: 1800, alt1: 2300, dur: 360 },
    { x: (f) => -150 + 150 * Math.min(1, f * 8), y0: 1500, y1: 1500, alt0: 2300, alt1: 2300, dur: 20 },
    { x: (f) => 25 * Math.sin(f * 20), y0: 1500, y1: 0, alt0: 2300, alt1: 1800, dur: 120 },
    { x: (f) => -150 * Math.min(1, f * 8), y0: 0, y1: 0, alt0: 1800, alt1: 1800, dur: 20 },
    { x: () => -150, y0: 0, y1: 1500, alt0: 1800, alt1: 2300, dur: 360 },
    { x: (f) => -150 + 150 * Math.min(1, f * 8), y0: 1500, y1: 1500, alt0: 2300, alt1: 2300, dur: 20 },
    { x: (f) => 20 * Math.sin(f * 10), y0: 1500, y1: 800, alt0: 2300, alt1: 2070, dur: 60 },
    { x: (f) => 250 * f, y0: 800, y1: 700, alt0: 2070, alt1: 2040, dur: 20 },
    { x: (f) => 250 + 20 * Math.sin(f * 10), y0: 700, y1: 0, alt0: 2040, alt1: 1800, dur: 60 },
  ],
  T0,
);
const run1 = { index: 0, start: T0 + 380, end: T0 + 499 };
const run2 = { index: 1, start: T0 + 880, end: T0 + 1019 };

test('descente sur une seule piste : Cucumelle, rouge', () => {
  const proj = projector(LAT0, LON0);
  const day = analyzeDay(gps, [run1], map, 'Test', 0);
  const d = day.runs[0];
  eq(d.name, 'Cucumelle', 'piste principale');
  eq(d.color, 'rouge', 'couleur');
  eq(d.segments.filter((s) => s.key).length, 1, 'un seul morceau malgré les virages (±25 m)');
  between(d.segments[0].distanceM, 1400, 2200, 'distance parcourue');
  assert(proj([LAT0, LON0])[0] === 0, 'projection centrée');
});

test('changement de piste en cours de descente : Cucumelle → Aiglière', () => {
  const day = analyzeDay(gps, [run1, run2], map, 'Test', 0);
  const d = day.runs[1];
  const named = d.segments.filter((s) => s.key).map((s) => s.name);
  eq(named, ['Cucumelle', 'Aiglière'], 'morceaux reconnus');
  eq(runLabel(d), 'Cucumelle → Aiglière', 'libellé');
  eq(day.pisteKeys.length, 2, 'deux pistes différentes dans la journée');
  assert(day.metersByColor.rouge > 0 && day.metersByColor.bleue > 0, 'mètres par couleur');
});

test('remontées : 2 montées sur le TS du Bois', () => {
  const day = analyzeDay(gps, [run1, run2], map, 'Test', 0);
  eq(day.lifts.length, 2, 'nombre de montées');
  assert(day.lifts.every((l) => l.name === 'TS du Bois' && l.kind === 'chair_lift'), 'télésiège reconnu');
  between(day.lifts[0].end - day.lifts[0].start, 300, 380, 'durée de la montée');
});

test('hors piste : loin de toute piste, aucun nom inventé', () => {
  const off = track([{ x: () => 3000, y0: 1500, y1: 0, alt0: 2300, alt1: 1800, dur: 120 }], T0);
  const segs = matchRun(off, [], projector(LAT0, LON0));
  assert(segs.every((s) => s.key === null), 'aucune piste');
  const day = analyzeDay(off, [{ index: 0, start: T0, end: T0 + 119 }], map, null, 0);
  eq(day.runs[0].name, null, 'pas de nom');
  eq(day.runs[0].color, 'inconnue', 'pas de couleur');
});

test('nouvelles pistes : absentes des sorties précédentes', () => {
  const day = analyzeDay(gps, [run1, run2], map, 'Test', 0);
  const before = analyzeDay(gps, [run1], map, 'Test', 0);
  const fresh = newPistes(day, [before, undefined]);
  eq([...fresh].map((k) => k.split('|')[0]), ['aiglière'], 'seule l’Aiglière est nouvelle');
});

test('sans carte : journée « no-map », remontées quand même comptées', () => {
  const d = dayWithoutMap(gps, 'Test', 'no-map', 0);
  eq(d.status, 'no-map', 'statut');
  eq(d.runs.length, 0, 'pas de pistes');
  eq(d.lifts.length, 2, 'remontées détectées par l’altitude');
  const empty = analyzeDay(gps, [run1], { ...map, pistes: [], lifts: [] }, null, 0);
  eq(empty.status, 'no-pistes', 'carte vide');
});

test('erreurs Overpass : serveur saturé ou réponse tronquée détectés', () => {
  eq(overpassError({ elements: [] }), null, 'réponse normale');
  eq(overpassError({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' }) !== null, true, 'délai dépassé');
  eq(overpassError({ elements: [], remark: 'runtime error: out of memory' }) !== null, true, 'mémoire');
  eq(overpassError('<html>busy</html>') !== null, true, 'pas du JSON Overpass');
});

test('remontées : deux télésièges enchaînés après une courte descente restent deux montées', () => {
  const g = track(
    [
      { x: () => -150, y0: 0, y1: 1500, alt0: 1800, alt1: 2300, dur: 360 },
      { x: () => -150, y0: 1500, y1: 1350, alt0: 2300, alt1: 2240, dur: 30 },
      { x: () => -150, y0: 1350, y1: 2800, alt0: 2240, alt1: 2700, dur: 360 },
    ],
    T0,
  );
  eq(dayWithoutMap(g, null, 'no-map', 0).lifts.length, 2, 'pas fusionnées par-dessus la descente');
});
