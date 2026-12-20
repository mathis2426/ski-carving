/**
 * Simule une journée (télésiège + descente avec virages connus) et vérifie que l'analyse
 * retrouve les bons chiffres. Lancer : npx tsx scripts/simulate.ts
 */
import { LiveEdge } from '../src/analysis/liveEdge';
import { analyzeSession } from '../src/analysis/session';
import { GpsPoint, MotionSample } from '../src/analysis/types';

type M = number[][];
const mul = (a: M, b: M): M => a.map((r) => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
const tr = (a: M): M => a[0].map((_, j) => a.map((r) => r[j]));
const mv = (a: M, v: number[]) => a.map((r) => r.reduce((s, x, k) => s + x * v[k], 0));
const Rx = (a: number): M => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = (a: number): M => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rz = (a: number): M => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const rad = (d: number) => (d * Math.PI) / 180;

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = (k: number) => (rnd() - 0.5) * 2 * k;

// AirPod scotché de travers sur la chaussure : orientation quelconque.
const mount = mul(Rz(rad(70)), mul(Rx(rad(35)), Ry(rad(-20))));

const t0 = 1_766_000_000;
const motion: MotionSample[] = [];
const gps: GpsPoint[] = [];
let lat = 45.57;
let lon = 6.8;
let alt = 1600;

// 1) Télésiège : 6 min, +330 m, vitesse 2,5 m/s vers le nord, chaussure immobile.
for (let s = 0; s < 360; s++) {
  lat += (2.5 / 111320);
  alt += 330 / 360;
  gps.push({ t: t0 + s, lat, lon, alt: alt + noise(1.5), speed: 2.5, acc: 5 });
}
for (let i = 0; i < 360 * 25; i++) {
  const g = mv(tr(mount), [0, 0, -1]);
  motion.push({ t: t0 + i / 25, gx: g[0], gy: g[1], gz: g[2], rx: noise(0.02), ry: noise(0.02), rz: noise(0.02), ax: noise(0.01), ay: noise(0.01), az: noise(0.01) });
}

// 2) Descente : 24 virages de 1,6 s ; à droite 45°, à gauche 36° ; virages 3, 7 et 9 dérapés (pivotés).
const T0 = t0 + 370;
const turns = 24;
const turnDur = 1.6;
const skid = new Set([2, 6, 8]);
const speed = 12; // m/s
let heading = Math.PI; // vers le sud
let yawBoot = 0;
const runDur = turns * turnDur;
const dt = 1 / 25;
let posLat = lat;
let posLon = lon;
let a = alt;
for (let i = 0; i * dt < runDur; i++) {
  const t = i * dt;
  const k = Math.floor(t / turnDur);
  const ph = (t % turnDur) / turnDur;
  const right = k % 2 === 1;
  const peak = right ? 45 : 36;
  const sk = skid.has(k);
  const edge = (sk ? 18 : peak) * Math.sin(Math.PI * ph) * (right ? 1 : -1);
  // Cap de la trajectoire : +/- 50° par virage (moins si dérapé), la chaussure pivote toujours de 50°.
  const dHead = rad(50 / turnDur) * Math.sin(Math.PI * ph) * (Math.PI / 2) * (right ? -1 : 1);
  heading += dHead * dt * (sk ? 0.25 : 1);
  yawBoot += dHead * dt;
  posLat += (speed * Math.cos(heading) * dt) / 111320;
  posLon += (speed * Math.sin(heading) * dt) / (111320 * Math.cos(rad(posLat)));
  a -= 0.33 * speed * dt;
  const boot = mul(Rz(yawBoot), Ry(rad(edge)));
  const R = mul(boot, mount);
  const g = mv(tr(R), [0, 0, -1]);
  const edgeRate = rad((sk ? 18 : peak) * Math.cos(Math.PI * ph) * (Math.PI / turnDur)) * (right ? 1 : -1);
  const wWorld = [0, 0, dHead];
  const wBootLocal = [0, edgeRate, 0];
  const wSensor = mv(tr(R), wWorld).map((x, j) => x + mv(tr(mount), wBootLocal)[j]);
  motion.push({ t: T0 + t, gx: g[0] + noise(0.01), gy: g[1] + noise(0.01), gz: g[2] + noise(0.01), rx: wSensor[0], ry: wSensor[1], rz: wSensor[2], ax: noise(0.05), ay: noise(0.05), az: noise(0.05) });
  if (i % 25 === 0) gps.push({ t: T0 + t, lat: posLat, lon: posLon, alt: a + noise(1.5), speed, acc: 4 });
}
// Petite pause en bas.
for (let s = 1; s <= 30; s++) gps.push({ t: T0 + runDur + s, lat: posLat, lon: posLon, alt: a + noise(1), speed: 0, acc: 4 });

const summary = analyzeSession('test', t0, T0 + runDur + 30, 'Simulation', motion, gps);
const r = summary.runs[0];
const fails: string[] = [];
const check = (name: string, ok: boolean, got: unknown) => { console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${name} : ${JSON.stringify(got)}`); if (!ok) fails.push(name); };
check('1 descente détectée', summary.runs.length === 1, summary.runs.length);
if (r) {
  check('~24 virages', Math.abs(r.turnCount - turns) <= 2, r.turnCount);
  check('carre droite ~45°', Math.abs(r.edgeRight - 45) <= 6, r.edgeRight);
  check('carre gauche plus faible que droite', r.edgeLeft < r.edgeRight - 4, r.edgeLeft);
  const sk = r.turns.filter((t) => !t.carved).map((t) => t.index);
  check('virages dérapés = 2, 6, 8', [2, 6, 8].every((i) => sk.includes(i)) && sk.length <= 4, sk);
  check('rythme ~37 virages/min', Math.abs(r.rhythm - 37.5) <= 6, r.rhythm);
  check('vitesse max ~43 km/h', Math.abs(r.speedMaxKmh - 43) <= 5, r.speedMaxKmh);
  check('score entre 40 et 95', r.score >= 40 && r.score <= 95, r.score);
  console.log('Conseils :', r.advice);
}
if (fails.length) { console.error(`\n${fails.length} vérification(s) en échec`); process.exit(1); }

// ---- Angle en direct : rester incliné à 60° ne doit pas faire redescendre l'angle vers 0.
{
  const le = new LiveEdge();
  le.calibrate();
  let out = 0;
  const vals: number[] = [];
  for (let i = 0; i < 25 * 20; i++) {
    const t = i / 25;
    // 2 s à plat, geste « penche à droite » (2 à 3 s), puis bascule à droite jusqu'à 60° en 1 s, puis maintien 16 s.
    const edge = t < 2 ? 0 : t < 3 ? 25 : t < 3.5 ? 0 : Math.min(60, (t - 3.5) * 60);
    const R = mul(Ry(rad(edge)), mount);
    const g = mv(tr(R), [0, 0, -1]);
    const yaw = t >= 2 && t < 3 ? -0.8 : 0;
    const w = mv(tr(R), [0, 0, yaw]);
    out = le.push({ t, gx: g[0], gy: g[1], gz: g[2], rx: w[0], ry: w[1], rz: w[2], ax: 0, ay: 0, az: 0 });
    vals.push(out);
  }
  const ok = Math.abs(out - 60) <= 3;
  console.log(`${ok ? 'OK ' : 'ÉCHEC'} angle en direct maintenu à 60° après 17 s : ${out.toFixed(1)}`);
  if (!ok) process.exit(1);
}
console.log('\nToutes les vérifications passent.');
