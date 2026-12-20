import { LiveEdge } from '../../src/analysis/liveEdge';
import { MotionSample } from '../../src/analysis/types';
import { assert, between, eq, near, suite, test } from './harness';
import { Day, I3, Rx, Ry, Rz, alternating, mul, mv, rad, randomMount, rng, tr } from './sim';

suite('angle en direct');

/** Pose fixe de la chaussure (carre en degrés, positive à droite), avec un lacet donné (rad/s, négatif = droite). */
function pose(mount: number[][], t: number, edgeDeg: number, yawRate = 0, noise?: ReturnType<typeof rng>): MotionSample {
  const R = mul(mul(Rx(rad(edgeDeg)), Ry(rad(12))), mount);
  const g = mv(tr(R), [0, 0, -1]);
  const w = mv(tr(R), [0, 0, yawRate]);
  const n = (k: number) => (noise ? noise.gauss(k) : 0);
  return { t, gx: g[0] + n(0.01), gy: g[1] + n(0.01), gz: g[2] + n(0.01), rx: w[0] + n(0.05), ry: w[1] + n(0.05), rz: w[2] + n(0.05), ax: 0, ay: 0, az: 0 };
}

test('calibration : 0° et « calibrating » pendant 1,5 s', () => {
  const le = new LiveEdge();
  le.calibrate();
  assert(le.calibrating, 'calibration en cours au départ');
  for (let i = 0; i < 30; i++) eq(le.push(pose(I3, i / 25, 0)), 0, 'angle pendant la calibration');
  assert(le.calibrating, 'encore en calibration à 1,2 s');
  for (let i = 30; i < 50; i++) le.push(pose(I3, i / 25, 0));
  assert(!le.calibrating, 'calibration terminée après 1,5 s');
});

test('maintien à 60° (droite et gauche) pendant 20 s, 20 fixations aléatoires', () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const side of [1, -1]) {
      const r = rng(seed * 31 + side);
      const mount = randomMount(r);
      const le = new LiveEdge();
      le.calibrate();
      let out = 0;
      let min = Infinity;
      for (let i = 0; i < 25 * 23; i++) {
        const t = i / 25;
        const edge = t < 2 ? 0 : Math.min(60, (t - 2) * 60) * side;
        const yaw = t >= 2 && t < 3 ? -0.8 * side : 0;
        out = le.push(pose(mount, t, edge, yaw, r));
        if (t > 4) min = Math.min(min, out * side);
      }
      near(out, 60 * side, 3, `graine ${seed} côté ${side} : angle final`);
      assert(min > 55, `graine ${seed} côté ${side} : l'angle est redescendu à ${min.toFixed(1)}`);
    }
  }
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
      le.calibrate();
      const start = d.runs[0].start;
      let wrong = 0;
      let total = 0;
      for (const s of d.motion) {
        const a = le.push(s);
        if (s.t < start + 5) continue;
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
  le.calibrate();
  for (let i = 0; i < 100; i++) le.push(pose(I3, i / 25, i < 50 ? 0 : 30, i < 60 ? -0.5 : 0));
  le.calibrate();
  assert(le.calibrating, 'calibration relancée');
  eq(le.push(pose(I3, 5, 30)), 0, 'angle pendant la nouvelle calibration');
  for (let i = 1; i < 60; i++) le.push(pose(I3, 5 + i / 25, 30));
  // Nouvelle référence = 30° : l'angle doit revenir près de 0.
  between(Math.abs(le.push(pose(I3, 8, 30))), 0, 2, 'angle sur la nouvelle référence');
});

test('côté inconnu avant le premier virage, connu après, oublié à la recalibration', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (const side of [1, -1]) {
      const r = rng(seed * 17 + side);
      const mount = randomMount(r);
      const le = new LiveEdge();
      le.calibrate();
      // Calibration, puis on penche le pied sans tourner (sur place, ou sur le télésiège).
      for (let i = 0; i < 25 * 6; i++) {
        const t = i / 25;
        le.push(pose(mount, t, t < 2 ? 0 : Math.min(30, (t - 2) * 30) * side, 0, r));
        if (t > 1.6) assert(!le.sideKnown, `graine ${seed} côté ${side} : côté annoncé sans virage (t = ${t.toFixed(1)} s)`);
      }
      // Premier virage : on tourne en restant incliné.
      let knownAt = -1;
      for (let i = 0; i < 25 * 3; i++) {
        const t = 6 + i / 25;
        const a = le.push(pose(mount, t, 40 * side, -0.8 * side, r));
        if (knownAt < 0 && le.sideKnown) knownAt = t - 6;
        if (le.sideKnown && t > 7.5) assert(Math.sign(a) === side, `graine ${seed} côté ${side} : mauvais signe une fois le côté connu`);
      }
      assert(knownAt >= 0 && knownAt < 1.5, `graine ${seed} côté ${side} : côté connu après ${knownAt.toFixed(2)} s de virage`);
      le.calibrate();
      assert(!le.sideKnown, 'côté oublié après recalibration');
    }
  }
});
