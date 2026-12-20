/** Mini exécuteur de tests, sans dépendance : `test(nom, fn)`, puis `run()` sort avec le code 1 en cas d'échec. */
type Case = { name: string; fn: () => void | Promise<void> };
const cases: Case[] = [];
let currentFile = '';

export const suite = (name: string) => {
  currentFile = name;
};

export const test = (name: string, fn: () => void | Promise<void>) => {
  cases.push({ name: `${currentFile} › ${name}`, fn });
};

export class AssertionError extends Error {}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionError(msg);
}

export function near(got: number, want: number, tol: number, what: string) {
  assert(Number.isFinite(got), `${what} : valeur non finie (${got})`);
  assert(Math.abs(got - want) <= tol, `${what} : obtenu ${round(got)}, attendu ${want} ± ${tol}`);
}

export function between(got: number, lo: number, hi: number, what: string) {
  assert(Number.isFinite(got), `${what} : valeur non finie (${got})`);
  assert(got >= lo && got <= hi, `${what} : obtenu ${round(got)}, attendu entre ${lo} et ${hi}`);
}

export function eq<T>(got: T, want: T, what: string) {
  assert(JSON.stringify(got) === JSON.stringify(want), `${what} : obtenu ${JSON.stringify(got)}, attendu ${JSON.stringify(want)}`);
}

/** Vérifie qu'aucun nombre d'un objet (récursivement) n'est NaN ou infini. */
export function allFinite(obj: unknown, what: string, path = '') {
  if (typeof obj === 'number') assert(Number.isFinite(obj), `${what} : ${path || 'valeur'} = ${obj}`);
  else if (Array.isArray(obj)) obj.forEach((v, i) => allFinite(v, what, `${path}[${i}]`));
  else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) allFinite(v, what, path ? `${path}.${k}` : k);
}

const round = (x: number) => Math.round(x * 100) / 100;

export async function run() {
  let failed = 0;
  const t0 = Date.now();
  for (const c of cases) {
    const s = Date.now();
    try {
      await c.fn();
      console.log(`  ok    ${c.name} (${Date.now() - s} ms)`);
    } catch (e) {
      failed++;
      console.log(`  ÉCHEC ${c.name}\n        ${e instanceof AssertionError ? e.message : (e as Error)?.stack ?? String(e)}`);
    }
  }
  console.log(`\n${cases.length - failed}/${cases.length} tests réussis en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (failed) {
    console.error(`${failed} test(s) en échec`);
    process.exit(1);
  }
}
