import { Directory, File, Paths } from 'expo-file-system';

import { haversine } from '../analysis/math';
import { fetchJson } from '../net';
import { overpassError, overpassQuery, parseOverpass } from './osm';
import { SkiMap } from './types';

/**
 * Cartes des pistes gardées sur l'iPhone : téléchargées une fois (au pied des pistes, avec du réseau),
 * puis utilisables sans réseau en haut des pistes.
 */

/** Rayon téléchargé autour du point (m) : couvre un grand domaine depuis son centre. */
const RADIUS_M = 9000;
/** Une carte est réutilisée si le point est à moins de RADIUS_M − MARGIN_M de son centre. */
const MARGIN_M = 3000;
/** Au-delà, on essaie de la rafraîchir (on garde l'ancienne si le réseau manque). */
const MAX_AGE_S = 60 * 24 * 3600;

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const dir = () => {
  const d = new Directory(Paths.document, 'skimaps');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

const nameFor = (lat: number, lon: number) => `${lat.toFixed(3)}_${lon.toFixed(3)}.json`;

async function readMap(f: File): Promise<SkiMap | null> {
  try {
    const m = JSON.parse(await f.text()) as SkiMap;
    return m?.v === 1 && Array.isArray(m.pistes) ? m : null;
  } catch {
    return null;
  }
}

/** Carte déjà téléchargée qui couvre ce point, la plus récente. */
export async function cachedMap(lat: number, lon: number): Promise<SkiMap | null> {
  let best: SkiMap | null = null;
  for (const entry of dir().list()) {
    if (!(entry instanceof File) || !entry.name.endsWith('.json')) continue;
    const [la, lo] = entry.name.replace('.json', '').split('_').map(Number);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
    if (haversine(lat, lon, la, lo) > RADIUS_M - MARGIN_M) continue;
    const m = await readMap(entry);
    if (m && (!best || m.fetchedAt > best.fetchedAt)) best = m;
  }
  return best;
}

/**
 * Télécharge les pistes autour d'un point depuis OpenStreetMap. Un serveur surchargé (erreur HTTP,
 * ou réponse 200 avec une erreur dans « remark ») fait passer au suivant ; une coupure réseau arrête
 * tout de suite (inutile d'attendre les autres serveurs sans réseau).
 */
export async function downloadMap(lat: number, lon: number): Promise<SkiMap> {
  const body = `data=${encodeURIComponent(overpassQuery(lat, lon, RADIUS_M))}`;
  let lastError: unknown = null;
  // Les serveurs publics sont souvent saturés (502, page d'erreur au lieu du JSON, délai dépassé) :
  // on essaie les suivants, et on refait un tour après une courte pause.
  const tries = [...ENDPOINTS, ...ENDPOINTS];
  for (let i = 0; i < tries.length; i++) {
    const url = tries[i];
    if (i === ENDPOINTS.length) await new Promise((r) => setTimeout(r, 4000));
    let json: unknown;
    try {
      json = await fetchJson(
        url,
        { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'SkiCarving/1.0 (app perso)' }, body },
        35000,
      );
    } catch (e) {
      lastError = e;
      // Seule une vraie coupure réseau (TypeError de fetch) arrête tout : les autres serveurs n'y changeraient rien.
      if (isOffline(e)) break;
      continue;
    }
    const remark = overpassError(json);
    if (remark) {
      lastError = new Error(remark);
      continue;
    }
    const map = parseOverpass(json, { lat, lon }, RADIUS_M, Date.now() / 1000);
    // Une carte vide n'est pas gardée : on redemandera la prochaine fois (OSM peut être complété entre-temps).
    if (map.pistes.length || map.lifts.length) {
      const f = new File(dir(), nameFor(lat, lon));
      if (!f.exists) f.create();
      await f.write(JSON.stringify(map));
    }
    return map;
  }
  throw lastError ?? new Error('Aucun serveur OpenStreetMap disponible');
}

/** fetch lève une TypeError quand il n'y a pas de réseau ; un JSON illisible (SyntaxError) ou un délai (AbortError) viennent du serveur. */
export function isOffline(e: unknown): boolean {
  return e instanceof TypeError;
}

const inFlight = new Map<string, Promise<SkiMap | null>>();

/**
 * Carte des pistes autour d'un point : celle de l'iPhone si elle existe (rafraîchie si trop vieille),
 * sinon téléchargée. null si aucune n'est disponible (pas de réseau).
 */
export function ensureMap(lat: number, lon: number): Promise<SkiMap | null> {
  const key = nameFor(lat, lon);
  const running = inFlight.get(key);
  if (running) return running;
  const p = (async () => {
    const cached = await cachedMap(lat, lon).catch(() => null);
    if (cached && Date.now() / 1000 - cached.fetchedAt < MAX_AGE_S) return cached;
    try {
      return await downloadMap(lat, lon);
    } catch {
      return cached;
    }
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}
