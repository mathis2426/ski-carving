import { analyzeSession } from '../../src/analysis/session';
import { cleanPlace } from '../../src/theme';
import { GPS_HEADER, MOTION_HEADER, gpsLines, motionLines, parseGpsCsv, parseMotionCsv, rebuildSummary, startFromId } from '../../src/storage/csv';
import { assert, eq, near, suite, test } from './harness';
import { Day, alternating, randomMount, rng } from './sim';

suite('reprise après plantage (CSV)');

const day = () => {
  const r = rng(77);
  const d = new Day({ mount: randomMount(r), r });
  d.stand(60);
  d.descend(alternating(24, (_, side) => ({ edge: side === 'right' ? 42 : 36, dur: 1.6 })));
  d.stand(60);
  d.lift(300);
  d.stand(30);
  d.descend(alternating(20, (_, side) => ({ edge: side === 'right' ? 40 : 35, dur: 1.7 })));
  d.stand(60);
  return d;
};

test('aller-retour CSV : mêmes échantillons (à la précision d’écriture près)', () => {
  const d = day();
  const m = parseMotionCsv(MOTION_HEADER + motionLines(d.motion));
  const g = parseGpsCsv(GPS_HEADER + gpsLines(d.gps));
  eq(m.length, d.motion.length, 'échantillons AirPod');
  eq(g.length, d.gps.length, 'points GPS');
  near(m[100].gx, d.motion[100].gx, 1e-4, 'gx');
  near(g[50].lat, d.gps[50].lat, 1e-7, 'latitude');
});

test('ligne tronquée en fin de fichier, lignes vides et illisibles ignorées', () => {
  const ok = '1766000000.000,0.1,0.2,-0.97,0,0,0,0,0,0\n';
  const text = MOTION_HEADER + ok + '\n' + '1766000000.040,abc,0.2,-0.97,0,0,0,0,0,0\n' + '1766000000.080,0.1,0.2\n' + ok.replace('000.000', '000.120') + '1766000000.160,0.1,0.2,-0.9';
  const m = parseMotionCsv(text);
  eq(m.length, 2, 'lignes valides');
  eq(m[1].t, 1766000000.12, 'deuxième échantillon');

  const gps = GPS_HEADER + '1766000000.00,45.1234567,6.1234567,,,\n' + '1766000001.00,45.1,6.1,2000.5,12.30,5.0\n' + '1766000002.00,999,6.1,2000,1,1\n' + '1766000003.00,45.1,6.1,20';
  const g = parseGpsCsv(gps);
  eq(g.length, 2, 'points GPS valides');
  eq(g[0].alt, null, 'altitude absente = null');
  eq(g[1].speed, 12.3, 'vitesse');
});

test('fichiers vides ou en-tête seul : rien à récupérer', () => {
  eq(rebuildSummary('x', '', ''), null, 'aucune donnée');
  eq(rebuildSummary('x', MOTION_HEADER, GPS_HEADER), null, 'en-têtes seuls');
});

test('identifiant de session → heure de début', () => {
  const t = Date.parse('2026-12-20T09:15:30.123Z') / 1000;
  eq(startFromId(new Date(t * 1000).toISOString().replace(/[:.]/g, '-')), t, 'heure lue dans l’identifiant');
  eq(startFromId('pas-une-date'), null, 'identifiant inconnu');
});

test('sortie interrompue en pleine écriture : même analyse que l’original', () => {
  const d = day();
  const id = new Date(d.gps[0].t * 1000).toISOString().replace(/[:.]/g, '-');
  // Plantage pendant l'écriture : la dernière ligne de chaque fichier est coupée au milieu.
  const motionText = MOTION_HEADER + motionLines(d.motion) + '1799999999.000,0.12';
  const gpsText = GPS_HEADER + gpsLines(d.gps) + '1799999999.00,45.';
  const s = rebuildSummary(id, motionText, gpsText, 'Test');
  assert(s, 'résumé reconstruit');
  const ref = analyzeSession(id, s.startedAt, s.endedAt, 'Test', d.motion, d.gps);
  eq(s.runs.length, 2, 'descentes retrouvées');
  eq(s.runs.length, ref.runs.length, 'même nombre de descentes');
  near(s.score, ref.score, 2, 'score');
  near(s.turnCount, ref.turnCount, 1, 'virages');
  near(s.startedAt, d.gps[0].t, 0.01, 'début');
  assert(s.endedAt >= s.startedAt, 'fin après le début');
});

test('renommer le lieu : espaces nettoyés, vide = aucun lieu', () => {
  eq(cleanPlace('  Val   Thorens '), 'Val Thorens', 'espaces');
  eq(cleanPlace('   '), null, 'vide');
  eq(cleanPlace('x'.repeat(60))?.length, 40, 'longueur max');
});
