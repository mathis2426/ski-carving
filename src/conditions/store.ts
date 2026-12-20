import { File, Paths } from 'expo-file-system';
import * as Location from 'expo-location';

import { fetchJson } from '../net';
import { SKIRADAR_URL, Station, nearestStation, parseStations, totalPages } from '../stations/skiradar';
import { Weather, parseWeather, weatherUrl } from '../weather/openMeteo';

/** Les bulletins des stations changent chaque matin : on relit la liste toutes les 3 h au plus. */
const STATIONS_MAX_AGE_S = 3 * 3600;
/** La météo est rafraîchie toutes les 15 min au plus. */
const WEATHER_MAX_AGE_S = 15 * 60;

type StationsCache = { fetchedAt: number; stations: Station[] };

const stationsFile = () => new File(Paths.document, 'stations.json');
let stationsMem: StationsCache | null = null;

async function readStationsFile(): Promise<StationsCache | null> {
  try {
    const f = stationsFile();
    if (!f.exists) return null;
    const c = JSON.parse(await f.text()) as StationsCache;
    return Array.isArray(c?.stations) ? c : null;
  } catch {
    return null;
  }
}

async function downloadStations(): Promise<StationsCache> {
  const first = await fetchJson(`${SKIRADAR_URL}&page=1`);
  const stations = parseStations(first);
  for (let p = 2; p <= totalPages(first); p++) stations.push(...parseStations(await fetchJson(`${SKIRADAR_URL}&page=${p}`)));
  if (!stations.length) throw new Error('Liste des stations vide');
  const c = { fetchedAt: Date.now() / 1000, stations };
  const f = stationsFile();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(c));
  return c;
}

let stationsInFlight: Promise<Station[]> | null = null;

/** Stations de France (et bulletins du jour) : celles de l'iPhone, rafraîchies si trop vieilles. */
export function getStations(force = false): Promise<Station[]> {
  if (stationsInFlight) return stationsInFlight;
  stationsInFlight = (async () => {
    stationsMem ??= await readStationsFile();
    const fresh = stationsMem && Date.now() / 1000 - stationsMem.fetchedAt < STATIONS_MAX_AGE_S;
    if (fresh && !force) return stationsMem!.stations;
    try {
      stationsMem = await downloadStations();
    } catch {
      // Pas de réseau : on garde l'ancienne liste.
    }
    return stationsMem?.stations ?? [];
  })().finally(() => {
    stationsInFlight = null;
  });
  return stationsInFlight;
}

/** Station la plus proche d'un point (null si aucune à moins de 12 km). */
export async function stationNear(lat: number, lon: number): Promise<Station | null> {
  return nearestStation(await getStations(), lat, lon)?.station ?? null;
}

const weatherMem = new Map<string, Weather>();

/** Météo d'une station (pied et sommet), gardée 15 min en mémoire. */
export async function getWeather(s: Pick<Station, 'id' | 'lat' | 'lon' | 'altBas' | 'altSommet'>, force = false): Promise<Weather | null> {
  const cached = weatherMem.get(s.id);
  const now = Date.now() / 1000;
  if (cached && !force && now - cached.fetchedAt < WEATHER_MAX_AGE_S) return cached;
  try {
    const w = parseWeather(await fetchJson(weatherUrl(s.lat, s.lon, s.altBas, s.altSommet)), now);
    if (w) weatherMem.set(s.id, w);
    return w ?? cached ?? null;
  } catch {
    return cached ?? null;
  }
}

/** Position actuelle, sans redemander l'autorisation : null si la localisation n'est pas autorisée. */
export async function currentPosition(): Promise<{ lat: number; lon: number } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 20 * 60 * 1000, requiredAccuracy: 3000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lon: pos.coords.longitude };
  } catch {
    return null;
  }
}
