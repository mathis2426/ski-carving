import { LiveEdge } from '../../src/analysis/liveEdge';
import { MotionSample } from '../../src/analysis/types';
import { assert, between, eq, near, suite, test } from './harness';
import { Day, I3, Rx, Ry, Rz, alternating, mul, mv, rad, randomMount, rng, tr } from './sim';

suite('angle en direct');

type R = ReturnType<typeof rng>;

/** Pose fixe de la chaussure (carre en degrés, positive à droite), avec un lacet (rad/s, négatif = droite) et une flexion avant. */
function pose(mount: number[][], t: number, edgeDeg: number, yawRate = 0, noise?: R, pitchDeg = 12): MotionSample {
  const Rm = mul(mul(Rx(rad(edgeDeg)), Ry(rad(pitchDeg))), mount);
  const g = mv(tr(Rm), [0, 0, -1]);
  const w = mv(tr(Rm), [0, 0, yawRate]);
  const n = (k: number) => (noise ? noise.gauss(k) : 0);
  return { t, gx: g[0] + n(0.01), gy: g[1] + n(0.01), gz: g[2] + n(0.01), rx: w[0] + n(0.05), ry: w[1] + n(0.05), rz: w[2] + n(0.05), ax: 0, ay: 0, az: 0 };
}

/** Calibration complète : 1,6 s à plat, puis pied penché à droite (25°) 0,8 s, puis retour à plat 0,4 s. Renvoie le temps de fin. */
function calibrate(le: LiveEdge, mount: number[][], t0 = 0, noise?: R, pitchDeg = 12) {
  le.calibrate();
  let t = t0;
  const end = t0 + 2.8;
  for (; t < end; t += 0.04) {
    const dt = t - t0;
    const edge = dt < 1.6 ? 0 : dt < 2.4 ? 25 : 0;
    le.push(pose(mount, t, edge, 0, noise, pitchDeg));
  }
  return t;
}

test('calibration en deux temps : à plat, puis « penche à droite »', () => {
  const le = new LiveEdge();
  le.calibrate();
  eq(le.calibStep, 'flat', 'étape 1 au départ');
  for (let i = 0; i < 30; i++) eq(le.push(pose(I3, i / 25, 0)), 0, 'angle pendant l’étape à plat');
  eq(le.calibStep, 'flat', 'encore à plat à 1,2 s');
  for (let i = 30; i < 50; i++) le.push(pose(I3, i / 25, 0));
  eq(le.calibStep, 'tilt', 'étape 2 après 1,5 s');
  assert(le.calibrating && !le.sideKnown, 'côté inconnu tant que le geste n’est pas fait');
  // Un petit mouvement (8°) ne valide pas le geste.
  for (let i = 50; i < 80; i++) le.push(pose(I3, i / 25, 8));
  eq(le.calibStep, 'tilt', 'pas validé par 8°');
  for (let i = 80; i < 100; i++) le.push(pose(I3, i / 25, 25));
  eq(le.calibStep, 'ready', 'validé par 25° tenus 0,4 s');
  assert(le.sideKnown && !le.autoMode, 'côté connu, mode geste');
});

test('à la maison, sans tourner : bon côté à chaque fois, 40 fixations aléatoires', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed * 13);
    const mount = randomMount(r);
    const le = new LiveEdge();
    let t = calibrate(le, mount, 0, r);
    let wrong = 0;
    let total = 0;
    // On penche le pied à gauche et à droite (40°), avec de la flexion de cheville, sans aucune rotation.
    for (; t < 60; t += 0.04) {
      const roll = 40 * Math.sin((2 * Math.PI * t) / 4);
      const pitch = 12 + 15 * Math.sin((2 * Math.PI * t) / 2.3);
      const a = le.push(pose(mount, t, roll, 0, r, pitch));
      if (Math.abs(roll) > 20) {
        total++;
        if (Math.sign(a) !== Math.sign(roll)) wrong++;
      }
    }
    eq(wrong, 0, `graine ${seed} : ${wrong}/${total} échantillons du mauvais côté`);
    void total;
  }
});

test('la flexion de cheville ne fausse pas l’angle de carre', () => {
  const r = rng(3);
  const mount = randomMount(r);
  const le = new LiveEdge();
  let t = calibrate(le, mount);
  let maxErr = 0;
  for (; t < 30; t += 0.04) {
    const pitch = 12 + 20 * Math.sin((2 * Math.PI * t) / 1.5);
    const a = le.push(pose(mount, t, 30, 0, undefined, pitch));
    if (t > 5) maxErr = Math.max(maxErr, Math.abs(a - 30));
  }
  assert(maxErr < 4, `écart max ${maxErr.toFixed(1)}° avec 20° de flexion`);
});

test('maintien à 60° (droite et gauche) pendant 20 s, 20 fixations aléatoires', () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const side of [1, -1]) {
      const r = rng(seed * 31 + side);
      const mount = randomMount(r);
      const le = new LiveEdge();
      const t0 = calibrate(le, mount, 0, r);
      let out = 0;
      let min = Infinity;
      for (let t = t0; t < t0 + 21; t += 0.04) {
        const edge = Math.min(60, (t - t0) * 60) * side;
        out = le.push(pose(mount, t, edge, 0, r));
        if (t > t0 + 2) min = Math.min(min, out * side);
      }
      near(out, 60 * side, 3, `graine ${seed} côté ${side} : angle final`);
      assert(min > 55, `graine ${seed} côté ${side} : l'angle est redescendu à ${min.toFixed(1)}`);
    }
  }
});

test('réactivité : l’angle suit une bascule rapide en moins de 0,2 s', () => {
  const le = new LiveEdge();
  const t0 = calibrate(le, I3);
  let reached = -1;
  for (let t = t0; t < t0 + 1; t += 0.04) {
    const a = le.push(pose(I3, t, 40));
    if (reached < 0 && a > 36) reached = t - t0;
  }
  assert(reached >= 0 && reached <= 0.2, `90 % atteints après ${reached.toFixed(2)} s`);
});

test('signe gauche / droite pendant une descente, y compris fixation alignée sur les axes', () => {
  const mounts = [I3, Rz(rad(90)), Rz(rad(-90)), Ry(rad(90)), Rx(rad(90))];
  const r0 = rng(5);
  for (let i = 0; i < 15; i++) mounts.push(randomMount(r0));
  mounts.forEach((mount, m) => {
    for (const pitch of [0, 12]) {
      const r = rng(1000 + m * 7 + pitch);
      const d = new Day({ mount, r, pitch });
      d.stand(3);
      d.descend(alternating(20, (_, side) => ({ edge: side === 'right' ? 45 : 36, dur: 1.6 })));
      const le = new LiveEdge();
      calibrate(le, mount, d.motion[0].t - 3, r, pitch);
      const start = d.runs[0].start;
      let wrong = 0;
      let total = 0;
      for (const s of d.motion) {
        const a = le.push(s);
        if (s.t < start) continue;
        const k = Math.floor((s.t - start) / 1.6);
        const ph = ((s.t - start) % 1.6) / 1.6;
        if (ph < 0.35 || ph > 0.65 || k >= 20) continue;
        total++;
        if (Math.sign(a) !== (k % 2 === 0 ? -1 : 1)) wrong++;
      }
      assert(wrong / total < 0.03, `fixation ${m} (tangage ${pitch}°) : ${wrong}/${total} échantillons du mauvais côté`);
    }
  });
});

test('recalibrer remet à zéro', () => {
  const le = new LiveEdge();
  let t = calibrate(le, I3);
  for (let i = 0; i < 50; i++) le.push(pose(I3, (t += 0.04), 30));
  le.calibrate();
  assert(le.calibrating && !le.sideKnown, 'calibration relancée, côté oublié');
  eq(le.push(pose(I3, (t += 0.04), 30)), 0, 'angle pendant la nouvelle calibration');
  // Nouvelle référence à 30° de la précédente, puis geste vers la droite.
  for (let i = 0; i < 40; i++) le.push(pose(I3, (t += 0.04), 30));
  for (let i = 0; i < 20; i++) le.push(pose(I3, (t += 0.04), 55));
  eq(le.calibStep, 'ready', 'nouvelle calibration terminée');
  let a = 0;
  for (let i = 0; i < 20; i++) a = le.push(pose(I3, (t += 0.04), 30));
  between(Math.abs(a), 0, 2, 'angle sur la nouvelle référence');
});

test('geste oublié : passage en mode automatique après 20 s, côté appris au premier virage', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (const side of [1, -1]) {
      const r = rng(seed * 17 + side);
      const mount = randomMount(r);
      const le = new LiveEdge();
      le.calibrate();
      let t = 0;
      // À plat 2 s, puis on attend sans faire le geste (petits mouvements < 15°).
      for (; t < 22.5; t += 0.04) le.push(pose(mount, t, t < 2 ? 0 : 6 * Math.sin(t), 0, r));
      assert(le.autoMode && !le.calibrating, `graine ${seed} : mode automatique après le délai`);
      assert(!le.sideKnown, `graine ${seed} : côté inconnu sans virage`);
      // On penche sans tourner : le côté reste inconnu.
      for (let t1 = t; t < t1 + 3; t += 0.04) le.push(pose(mount, t, Math.min(30, (t - t1) * 30) * side, 0, r));
      assert(!le.sideKnown, `graine ${seed} côté ${side} : côté annoncé sans virage`);
      // Premier virage : on tourne en restant incliné.
      let knownAt = -1;
      for (let t1 = t; t < t1 + 3; t += 0.04) {
        const a = le.push(pose(mount, t, 40 * side, -0.8 * side, r));
        if (knownAt < 0 && le.sideKnown) knownAt = t - t1;
        if (le.sideKnown && t > t1 + 1.5) assert(Math.sign(a) === side, `graine ${seed} côté ${side} : mauvais signe une fois le côté connu`);
      }
      assert(knownAt >= 0 && knownAt < 1.5, `graine ${seed} côté ${side} : côté connu après ${knownAt.toFixed(2)} s de virage`);
    }
  }
});
