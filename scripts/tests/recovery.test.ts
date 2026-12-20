import { SessionSummary } from '../../src/analysis/types';
import { GPS_HEADER, MOTION_HEADER, gpsLines, motionLines, parseMotionCsv } from '../../src/storage/csv';
import { Orphan, RecoverDeps, firstGpsPoint, recoverOrphans } from '../../src/storage/recoverCore';
import { assert, eq, suite, test } from './harness';
import { Day, alternating, randomMount, rng } from './sim';

suite('reprise après plantage (récupération)');

const idAt = (t: number) => new Date(t * 1000).toISOString().replace(/[:.]/g, '-');

const sortie = (seed: number, t0: number) => {
  const r = rng(seed);
  const d = new Day({ mount: randomMount(r), r }, t0);
  d.stand(30);
  d.descend(alternating(16, (_, side) => ({ edge: side === 'right' ? 40 : 35, dur: 1.6 })));
  d.stand(30);
  const t = d.gps[0].t;
  return { id: idAt(t), motion: MOTION_HEADER + motionLines(d.motion), gps: GPS_HEADER + gpsLines(d.gps) };
};

/** Faux disque en mémoire. */
function fakeDisk(files: Record<string, { motion: string; gps: string }>, active: string | null = null) {
  const saved: SessionSummary[] = [];
  const removed: string[] = [];
  const summaries = new Set<string>();
  const deps: RecoverDeps = {
    orphans: () =>
      Object.keys(files)
        .filter((id) => !summaries.has(id))
        .map<Orphan>((id) => ({ id, read: async () => files[id] })),
    isActive: (id) => id === active,
    hasSummary: (id) => summaries.has(id),
    placeOf: async () => null,
    save: async (s) => {
      summaries.add(s.id);
      saved.push(s);
    },
    remove: (id) => {
      removed.push(id);
      delete files[id];
    },
  };
  return { deps, saved, removed, summaries, setActive: (id: string | null) => (active = id) };
}

test('la sortie en cours (ou en pause) n’est jamais touchée', async () => {
  const a = sortie(1, 1766000000);
  const disk = fakeDisk({ [a.id]: a }, a.id);
  const out = await recoverOrphans(disk.deps);
  eq(out.length, 0, 'rien récupéré');
  eq(disk.saved.length, 0, 'rien sauvegardé');
  eq(disk.removed.length, 0, 'rien supprimé');
});

test('session démarrée ou terminée pendant la récupération : pas d’écrasement ni de suppression', async () => {
  const a = sortie(2, 1766000000);
  const vide = { motion: MOTION_HEADER, gps: GPS_HEADER };
  const disk = fakeDisk({ [a.id]: a, vide: vide });
  // Pendant la lecture, la sortie « a » est sauvegardée normalement, et « vide » devient la session en cours.
  const orphans = disk.deps.orphans();
  disk.deps.orphans = () =>
    orphans.map((o) => ({
      id: o.id,
      read: async () => {
        disk.summaries.add(a.id);
        disk.setActive('vide');
        return o.read();
      },
    }));
  const out = await recoverOrphans(disk.deps);
  eq(out.length, 0, 'rien récupéré');
  eq(disk.removed.length, 0, 'session en cours non supprimée');
});

test('dossiers vides ou en-têtes seuls supprimés, les autres récupérés, plus récente d’abord', async () => {
  const a = sortie(3, 1766000000);
  const b = sortie(4, 1766100000);
  const disk = fakeDisk({ [a.id]: a, vide: { motion: '', gps: '' }, entetes: { motion: MOTION_HEADER, gps: GPS_HEADER }, [b.id]: b });
  const out = await recoverOrphans(disk.deps);
  eq(out.map((s) => s.id), [b.id, a.id], 'ordre : plus récente d’abord');
  eq(disk.removed.sort(), ['entetes', 'vide'], 'dossiers vides supprimés');
  assert(out.every((s) => s.runs.length === 1), 'une descente par sortie');
});

test('une sortie illisible n’empêche pas les autres et n’est pas supprimée', async () => {
  const a = sortie(5, 1766000000);
  const disk = fakeDisk({ casse: { motion: '', gps: '' }, [a.id]: a });
  const base = disk.deps.orphans;
  disk.deps.orphans = () => base().map((o) => (o.id === 'casse' ? { ...o, read: async () => Promise.reject(new Error('E/S')) } : o));
  const out = await recoverOrphans(disk.deps);
  eq(out.map((s) => s.id), [a.id], 'l’autre est récupérée');
  eq(disk.removed.length, 0, 'rien supprimé');
});

test('CSV tronqué au milieu d’une ligne (et ligne collée à la suivante) : lignes abîmées ignorées', () => {
  const ok = (t: string) => `${t},0.1,0.2,-0.97,0,0,0,0,0,0\n`;
  const text = MOTION_HEADER + ok('1766000000.000') + '1766000000.040,0.1,0.2,-0.9' + ok('1766000000.080') + ok('1766000000.120');
  const m = parseMotionCsv(text);
  eq(m.map((s) => s.t), [1766000000, 1766000000.12], 'ligne collée rejetée');
  const desordre = MOTION_HEADER + ok('1766000000.120') + ok('1766000000.000');
  eq(parseMotionCsv(desordre).map((s) => s.t), [1766000000, 1766000000.12], 'remis dans l’ordre du temps');
});

test('premier point GPS pour le lieu', () => {
  eq(firstGpsPoint(GPS_HEADER + '1766000000.00,45.1234567,6.1234567,,,\n'), { lat: 45.1234567, lon: 6.1234567 }, 'point lu');
  eq(firstGpsPoint(GPS_HEADER), null, 'pas de point');
  eq(firstGpsPoint(GPS_HEADER + '1766000000.00,,6.1,,,\n'), null, 'latitude vide');
});

test('sortie de 4 h (360 000 échantillons) relue en moins de 5 s', () => {
  const line = (i: number) => `${(1766000000 + i / 25).toFixed(3)},0.1000,0.2000,-0.9700,0.0100,0.0200,0.0300,0.0000,0.0000,0.0000\n`;
  const parts: string[] = [MOTION_HEADER];
  for (let i = 0; i < 25 * 3600 * 4; i++) parts.push(line(i));
  const text = parts.join('');
  const t0 = Date.now();
  const m = parseMotionCsv(text);
  const ms = Date.now() - t0;
  eq(m.length, 360000, 'échantillons');
  assert(ms < 5000, `relecture trop lente : ${ms} ms`);
});
