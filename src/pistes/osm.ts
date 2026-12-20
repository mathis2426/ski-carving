import { Couleur, LatLon, Lift, Piste, SkiMap } from './types';

/**
 * Pistes et remontées d'OpenStreetMap (TypeScript pur, testable sans iPhone).
 * Données © contributeurs OpenStreetMap, licence ODbL.
 */

/** Remontées gardées (les gares, pylônes et téléphériques de marchandises sont ignorés). */
const LIFT_KINDS = new Set([
  'cable_car',
  'gondola',
  'mixed_lift',
  'chair_lift',
  'drag_lift',
  't-bar',
  'j-bar',
  'platter',
  'rope_tow',
  'magic_carpet',
  'zip_line',
]);

/** Requête Overpass : pistes de ski alpin et remontées dans un rayon autour d'un point. */
export function overpassQuery(lat: number, lon: number, radiusM: number): string {
  const around = `(around:${Math.round(radiusM)},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:90];
(
  way["piste:type"="downhill"]${around};
  relation["piste:type"="downhill"]${around};
  way["aerialway"]${around};
);
out tags geom;`;
}

type OsmGeom = { lat: number; lon: number };
type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Record<string, string>;
  geometry?: (OsmGeom | null)[];
  members?: { type: string; ref: number; role?: string; geometry?: (OsmGeom | null)[] }[];
};

/** Couleur d'une piste d'après ses étiquettes OSM (convention française). */
export function colorOf(tags: Record<string, string>): Couleur {
  const c = (tags['piste:colour'] ?? tags.colour ?? '').toLowerCase();
  if (c === 'green' || c === '#008000' || c === 'verte') return 'verte';
  if (c === 'blue' || c === '#0000ff' || c === 'bleue') return 'bleue';
  if (c === 'red' || c === '#ff0000' || c === 'rouge') return 'rouge';
  if (c === 'black' || c === '#000000' || c === 'noire') return 'noire';
  switch ((tags['piste:difficulty'] ?? '').toLowerCase()) {
    case 'novice':
      return 'verte';
    case 'easy':
      return 'bleue';
    case 'intermediate':
      return 'rouge';
    case 'advanced':
    case 'expert':
    case 'freeride':
    case 'extreme':
      return 'noire';
    default:
      return 'inconnue';
  }
}

const nameOf = (tags: Record<string, string>) => {
  const n = (tags['piste:name'] ?? tags.name ?? '').trim();
  return n || null;
};

const toLine = (g: (OsmGeom | null)[] | undefined): LatLon[] =>
  (g ?? []).filter((p): p is OsmGeom => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => [p.lat, p.lon]);

const closed = (line: LatLon[]) => line.length > 3 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1];

/**
 * Erreur signalée par Overpass dans une réponse HTTP 200 (« remark » : délai dépassé, mémoire…),
 * null si la réponse est utilisable.
 */
export function overpassError(json: unknown): string | null {
  const o = json as { remark?: unknown; elements?: unknown } | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.elements)) return 'Réponse Overpass illisible';
  const remark = typeof o.remark === 'string' ? o.remark : '';
  return /error|timed out|timeout|out of memory/i.test(remark) ? remark : null;
}

/** Transforme la réponse JSON d'Overpass en carte des pistes. */
export function parseOverpass(json: unknown, center: { lat: number; lon: number }, radiusM: number, fetchedAt: number): SkiMap {
  const elements: OsmElement[] = Array.isArray((json as { elements?: unknown })?.elements) ? (json as { elements: OsmElement[] }).elements : [];
  const pistes: Piste[] = [];
  const lifts: Lift[] = [];
  const wayPistes = new Map<number, Piste>();

  for (const e of elements) {
    if (e.type !== 'way' || !e.tags) continue;
    const line = toLine(e.geometry);
    if (line.length < 2) continue;
    if (e.tags['piste:type'] === 'downhill') {
      const p: Piste = {
        id: `w${e.id}`,
        name: nameOf(e.tags),
        color: colorOf(e.tags),
        line,
        area: closed(line) && (e.tags.area === 'yes' || e.tags.landuse != null),
      };
      pistes.push(p);
      wayPistes.set(e.id, p);
    } else if (e.tags.aerialway && LIFT_KINDS.has(e.tags.aerialway)) {
      lifts.push({ id: `w${e.id}`, name: nameOf(e.tags), kind: e.tags.aerialway, line });
    }
  }

  // Les pistes découpées en plusieurs morceaux sont souvent regroupées dans une relation qui porte le nom
  // et la couleur : les morceaux qui n'en ont pas en héritent.
  for (const e of elements) {
    if (e.type !== 'relation' || !e.tags || e.tags['piste:type'] !== 'downhill') continue;
    const name = nameOf(e.tags);
    const color = colorOf(e.tags);
    for (const m of e.members ?? []) {
      if (m.type !== 'way') continue;
      const known = wayPistes.get(m.ref);
      if (known) {
        if (!known.name && name) known.name = name;
        if (known.color === 'inconnue') known.color = color;
        continue;
      }
      const line = toLine(m.geometry);
      if (line.length < 2) continue;
      const p: Piste = { id: `w${m.ref}`, name, color, line, area: false };
      pistes.push(p);
      wayPistes.set(m.ref, p);
    }
  }

  return { v: 1, center, radiusM, fetchedAt, pistes, lifts };
}

/** Clé d'une piste, stable d'une sortie à l'autre : son nom et sa couleur s'il en a un, sinon son identifiant OSM. */
export const pisteKey = (p: Pick<Piste, 'id' | 'name' | 'color'>) => (p.name ? `${p.name.toLowerCase()}|${p.color}` : p.id);
