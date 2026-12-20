/**
 * Vérifie les vraies sources de données (réseau nécessaire) : npm run check:live
 * - SkiRadar : liste des stations et bulletins du jour
 * - Open-Meteo : météo pied + sommet d'une station
 * - OpenStreetMap (Overpass) : pistes et remontées des stations des Alpes du Sud, avec la part
 *   de pistes qui ont un nom et une couleur (ce que l'app pourra afficher)
 */
import { overpassError, parseOverpass, overpassQuery } from '../src/pistes/osm';
import { SKIRADAR_URL, parseStations, Station } from '../src/stations/skiradar';
import { parseWeather, weatherUrl } from '../src/weather/openMeteo';

const UA = { 'User-Agent': 'SkiCarving/1.0 (verification des donnees)', Accept: 'application/json' };
// Chaque requête est coupée au bout de 40 s : un serveur Overpass saturé ne doit pas bloquer toute la vérification.
const T = () => AbortSignal.timeout(40_000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(lat: number, lon: number, radius: number) {
  const body = `data=${encodeURIComponent(overpassQuery(lat, lon, radius))}`;
  const errors: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++)
    for (const url of ENDPOINTS) {
      try {
        const res = await fetch(url, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: T() });
        if (!res.ok) {
          errors.push(`${new URL(url).host} HTTP ${res.status}`);
          continue;
        }
        const text = await res.text();
        let json: unknown = null;
        try {
          json = JSON.parse(text);
        } catch {
          errors.push(`${new URL(url).host} pas du JSON : ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
          continue;
        }
        const err = overpassError(json);
        if (err) {
          errors.push(`${new URL(url).host} ${err.slice(0, 120)}`);
          continue;
        }
        return { map: parseOverpass(json, { lat, lon }, radius, Date.now() / 1000), url };
      } catch (e) {
        errors.push(`${new URL(url).host} ${String(e)}`);
      }
      await sleep(3000);
    }
  throw new Error(errors.join(' ; '));
}

async function main() {
  let failures = 0;

  // ---- SkiRadar
  const res = await fetch(`${SKIRADAR_URL}&page=1`, { headers: UA, signal: T() });
  const json = await res.json();
  const all = parseStations(json);
  console.log(`SkiRadar : HTTP ${res.status}, ${all.length} stations en France, ${all.filter((s) => s.bulletin).length} avec bulletin du jour`);
  if (all.length < 100) failures++;

  const south: Station[] = parseStations(await (await fetch(`${SKIRADAR_URL}&massif=alpes-du-sud`, { headers: UA, signal: T() })).json());
  console.log(`Alpes du Sud : ${south.length} stations`);

  // ---- Open-Meteo
  const sc = all.find((s) => s.id === 'serre-chevalier') ?? south[0];
  const wRes = await fetch(weatherUrl(sc.lat, sc.lon, sc.altBas, sc.altSommet), { headers: UA, signal: T() });
  const w = parseWeather(await wRes.json(), Date.now() / 1000);
  console.log(
    `Open-Meteo (${sc.name}) : HTTP ${wRes.status}, pied ${w?.base.now.temp} °C à ${w?.base.elevation} m, sommet ${w?.top?.now.temp} °C à ${w?.top?.elevation} m, isotherme ${w?.freezingM} m, ${w?.hours.length} heures, ${w?.days.length} jours`,
  );
  if (!w) failures++;

  // ---- OpenStreetMap, station par station (rayon 3 km autour du centre de la station)
  console.log('\nStation | pistes | avec nom | avec couleur | remontées | serveur');
  let okStations = 0;
  let done = 0;
  // Au plus 14 min de requêtes Overpass (le job est coupé à 20 min) : on publie ce qu'on a.
  const deadline = Date.now() + 14 * 60_000;
  // Les serveurs Overpass publics limitent chaque adresse IP : on vérifie un échantillon, bien espacé.
  const sample = south.filter((_, i) => i % 5 === 0);
  console.log(`Échantillon : ${sample.length} stations`);
  for (const s of sample) {
    if (Date.now() > deadline) {
      console.log(`… arrêt après ${done} stations (temps écoulé)`);
      break;
    }
    done++;
    try {
      const { map, url } = await overpass(s.lat, s.lon, 3000);
      const n = map.pistes.length;
      const named = map.pistes.filter((p) => p.name).length;
      const colored = map.pistes.filter((p) => p.color !== 'inconnue').length;
      const pct = (k: number) => (n ? `${Math.round((100 * k) / n)} %` : '–');
      console.log(`${s.name} | ${n} | ${pct(named)} | ${pct(colored)} | ${map.lifts.length} | ${new URL(url).host}`);
      if (n > 0) okStations++;
    } catch (e) {
      console.log(`${s.name} | erreur : ${String(e)}`);
    }
    await sleep(10_000);
  }
  console.log(`\n${okStations}/${done} stations vérifiées (${south.length} au total) avec des pistes dans OpenStreetMap`);
  if (okStations === 0) failures++;
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
