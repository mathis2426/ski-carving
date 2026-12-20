import { haversine } from '../analysis/math';

/**
 * Stations de ski françaises et bulletin du jour, d'après le flux ouvert SkiRadar (data.gouv.fr).
 * Données factuelles réutilisables avec attribution « skiradar.fr ». TypeScript pur, testable sans iPhone.
 */
export const SKIRADAR_URL = 'https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=500';

export type Bulletin = {
  statut: string | null;
  basCm: number | null;
  hautCm: number | null;
  pistesOuvertes: number | null;
  pistesTotal: number | null;
  remonteesOuvertes: number | null;
  remonteesTotal: number | null;
  derniereChute: string | null;
  /** Date du relevé (ISO), telle que publiée */
  releveLe: string | null;
};

export type Station = {
  id: string;
  name: string;
  domaine: string | null;
  lat: number;
  lon: number;
  altBas: number | null;
  altSommet: number | null;
  url: string | null;
  bulletin: Bulletin | null;
};

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const str = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null);

type Raw = Record<string, unknown>;

function parseBulletin(n: unknown): Bulletin | null {
  if (!n || typeof n !== 'object') return null;
  const b = n as Raw;
  return {
    statut: str(b.statut),
    basCm: num(b.basCm),
    hautCm: num(b.hautCm),
    pistesOuvertes: num(b.pistesOuvertes),
    pistesTotal: num(b.pistesTotal),
    remonteesOuvertes: num(b.remonteesOuvertes),
    remonteesTotal: num(b.remonteesTotal),
    derniereChute: str(b.derniereChute),
    releveLe: str(b.releveLe),
  };
}

/** Stations d'une page du flux. Les fiches sans coordonnées sont ignorées. */
export function parseStations(json: unknown): Station[] {
  const list = (json as { stations?: unknown })?.stations;
  if (!Array.isArray(list)) return [];
  const out: Station[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Raw;
    const geo = (s.geo ?? {}) as Raw;
    const alt = (s.altitudes ?? {}) as Raw;
    const lat = num(geo.lat);
    const lon = num(geo.lng);
    const id = str(s.id);
    const name = str(s.name);
    if (lat == null || lon == null || !id || !name) continue;
    out.push({
      id,
      name,
      domaine: str(s.domaine),
      lat,
      lon,
      altBas: num(alt.bas) ?? num(alt.village),
      altSommet: num(alt.sommet),
      url: str(s.url),
      bulletin: parseBulletin(s.neige),
    });
  }
  return out;
}

export const totalPages = (json: unknown) => {
  const n = (json as { totalPages?: unknown })?.totalPages;
  return typeof n === 'number' && n > 0 ? Math.min(n, 10) : 1;
};

/** Station la plus proche à moins de `maxKm` (par défaut 12 km), avec sa distance. */
export function nearestStation(stations: Station[], lat: number, lon: number, maxKm = 12): { station: Station; km: number } | null {
  let best: Station | null = null;
  let bestD = Infinity;
  for (const s of stations) {
    const d = haversine(lat, lon, s.lat, s.lon);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best && bestD <= maxKm * 1000 ? { station: best, km: bestD / 1000 } : null;
}

/** Nom affiché : « Serre Chevalier » plutôt que « Chantemerle » quand la station fait partie d'un domaine. */
export const stationLabel = (s: Station) => s.domaine ?? s.name;

/** Bulletin encore valable (relevé il y a moins de 36 h), sinon null. */
export function freshBulletin(s: Station, nowS: number): Bulletin | null {
  const b = s.bulletin;
  if (!b) return null;
  // Sans date lisible, impossible de savoir s'il est du jour : on ne l'affiche pas.
  const t = b.releveLe ? Date.parse(b.releveLe) / 1000 : NaN;
  if (!Number.isFinite(t) || nowS - t > 36 * 3600) return null;
  const useful = [b.basCm, b.hautCm, b.pistesOuvertes, b.remonteesOuvertes].some((x) => x != null);
  return useful ? b : null;
}
