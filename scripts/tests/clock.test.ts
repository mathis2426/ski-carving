import { createMotionClock } from '../../src/recording/clock';
import { near, suite, test } from './harness';
import { rng } from './sim';

suite('horloge AirPod');

test('aligne sur l\'heure murale malgré la latence', () => {
  const c = createMotionClock();
  const r = rng(1);
  const boot = 1_766_000_000 - 5000; // démarrage de l'iPhone
  let last = 0;
  for (let i = 0; i < 2000; i++) {
    const uptime = 5000 + i / 25;
    const wall = boot + uptime + 0.01 + Math.abs(r.gauss(0.05)); // arrivée avec retard
    last = c.toUnix(uptime, wall);
  }
  near(last, boot + 5000 + 1999 / 25, 0.02, 'heure Unix du dernier échantillon');
});

test('mise en veille : l\'horloge du capteur s\'arrête, on se recale', () => {
  const c = createMotionClock();
  const boot = 1_766_000_000;
  c.toUnix(100, boot + 100.02);
  // 1 h de veille : l'uptime n'a pas avancé pendant ce temps.
  const t = c.toUnix(101, boot + 3700 + 101.02);
  near(t, boot + 3700 + 101, 0.05, 'après la veille');
});

test('pic de latence ponctuel puis retour à la normale', () => {
  const c = createMotionClock();
  const boot = 1_766_000_000;
  c.toUnix(10, boot + 10.01);
  c.toUnix(10.04, boot + 13.5); // JS bloqué 3,5 s
  const t = c.toUnix(10.08, boot + 10.09);
  near(t, boot + 10.08, 0.02, 'recalé dès l\'échantillon suivant');
});
