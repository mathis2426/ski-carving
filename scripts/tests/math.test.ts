import { angleDiff, basisPerpendicular, bearing, clamp, cross, deg, dot, haversine, mean, norm, principalAxis, smooth, std, unit, Vec3 } from '../../src/analysis/math';
import { assert, eq, near, suite, test } from './harness';
import { rng } from './sim';

suite('math');

test('produit scalaire, vectoriel, norme', () => {
  eq(dot([1, 2, 3], [4, 5, 6]), 32, 'dot');
  eq(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1], 'x × y = z');
  near(norm([3, 4, 12]), 13, 1e-12, 'norme');
  const u = unit([0, 0, 5]);
  eq(u, [0, 0, 1], 'unit');
  const z = unit([0, 0, 0]);
  assert(z.every(Number.isFinite), 'unit du vecteur nul reste fini');
});

test('clamp, deg, mean, std', () => {
  eq(clamp(5, 0, 1), 1, 'clamp haut');
  eq(clamp(-5, 0, 1), 0, 'clamp bas');
  near(deg(Math.PI), 180, 1e-12, 'deg');
  eq(mean([]), 0, 'moyenne vide');
  eq(std([]), 0, 'std vide');
  eq(std([4]), 0, 'std un élément');
  near(std([2, 4, 4, 4, 5, 5, 7, 9]), 2, 1e-12, 'std population');
});

test('smooth = moyenne glissante naïve', () => {
  const r = rng(3);
  const xs = Array.from({ length: 200 }, () => r.range(-10, 10));
  for (const half of [0, 1, 3, 10, 500]) {
    const got = smooth(xs, half);
    xs.forEach((_, i) => {
      const w = xs.slice(Math.max(0, i - half), Math.min(xs.length, i + half + 1));
      near(got[i], mean(w), 1e-9, `smooth half=${half} i=${i}`);
    });
  }
  eq(smooth([], 3), [], 'smooth vide');
});

test('basisPerpendicular : base orthonormée pour des normales aléatoires', () => {
  const r = rng(5);
  const ns: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, -1]];
  for (let i = 0; i < 200; i++) ns.push(unit([r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)]));
  for (const n of ns) {
    const [a, b] = basisPerpendicular(n);
    near(norm(a), 1, 1e-9, 'e1 unitaire');
    near(norm(b), 1, 1e-9, 'e2 unitaire');
    near(dot(a, n), 0, 1e-9, 'e1 ⟂ n');
    near(dot(b, n), 0, 1e-9, 'e2 ⟂ n');
    near(dot(a, b), 0, 1e-9, 'e1 ⟂ e2');
  }
});

test('principalAxis retrouve la direction d\'un nuage allongé', () => {
  const r = rng(9);
  for (const angleDeg of [0, 30, 89, 90, 135, -60]) {
    const a = (angleDeg * Math.PI) / 180;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < 500; i++) {
      const s = r.gauss(1);
      const n = r.gauss(0.05);
      xs.push(s * Math.cos(a) - n * Math.sin(a) + 3);
      ys.push(s * Math.sin(a) + n * Math.cos(a) - 2);
    }
    const [ux, uy] = principalAxis(xs, ys);
    near(Math.abs(ux * Math.cos(a) + uy * Math.sin(a)), 1, 0.01, `axe à ${angleDeg}°`);
  }
});

test('haversine et bearing', () => {
  // 1° de latitude ≈ 111,2 km
  near(haversine(45, 6, 46, 6), 111195, 50, '1° de latitude');
  eq(haversine(45, 6, 45, 6), 0, 'même point');
  assert(Number.isFinite(haversine(0, 0, 0, 180)), 'antipodes : pas de NaN');
  near(haversine(0, 0, 0, 180), Math.PI * 6371000, 1, 'demi-tour de Terre');
  near(bearing(45, 6, 46, 6), 0, 1e-6, 'nord');
  near(bearing(45, 6, 44, 6), 180, 1e-6, 'sud');
  near(bearing(0, 0, 0, 1), 90, 1e-6, 'est');
  near(bearing(0, 0, 0, -1), 270, 1e-6, 'ouest');
});

test('angleDiff reste dans [-180, 180]', () => {
  eq(angleDiff(10, 30), 20, '10 → 30');
  eq(angleDiff(350, 10), 20, '350 → 10');
  eq(angleDiff(10, 350), -20, '10 → 350');
  const r = rng(11);
  for (let i = 0; i < 1000; i++) {
    const a = r.range(-1000, 1000);
    const b = r.range(-1000, 1000);
    const d = angleDiff(a, b);
    assert(d >= -180 && d <= 180, `angleDiff(${a}, ${b}) = ${d}`);
    near(((((a + d - b) % 360) + 540) % 360) - 180, 0, 1e-6, 'a + diff ≡ b');
  }
});
