import { freshBulletin, nearestStation, parseStations, stationLabel, totalPages } from '../../src/stations/skiradar';
import { fmtTemp, parseWeather, skyLabel, skyOf, weatherUrl } from '../../src/weather/openMeteo';
import { assert, eq, near, suite, test } from './harness';

suite('stations et météo');

const feed = {
  totalPages: 1,
  stations: [
    {
      id: 'serre-chevalier',
      name: 'Serre Chevalier',
      domaine: 'Serre Chevalier',
      geo: { lat: 44.944, lng: 6.567 },
      altitudes: { village: 1350, bas: 1200, sommet: 2800 },
      url: 'https://skiradar.fr/stations/serre-chevalier',
      neige: { statut: 'partiel', basCm: 35, hautCm: 180, pistesOuvertes: 42, pistesTotal: 82, remonteesOuvertes: 33, remonteesTotal: 57, releveLe: '2026-12-20T07:30:00Z' },
    },
    { id: 'chantemerle', name: 'Chantemerle', domaine: 'Serre Chevalier', geo: { lat: 44.933, lng: 6.586 }, altitudes: { bas: null, sommet: 2480 }, neige: null },
    { id: 'montgenevre', name: 'Montgenèvre', domaine: null, geo: { lat: 44.931, lng: 6.721 }, altitudes: { bas: 1860, sommet: 2648 } },
    { id: 'sans-geo', name: 'Sans coordonnées', geo: null },
  ],
};

test('lecture du flux SkiRadar', () => {
  const s = parseStations(feed);
  eq(s.length, 3, 'stations sans coordonnées ignorées');
  eq(s[0].bulletin?.pistesOuvertes, 42, 'pistes ouvertes');
  eq(s[1].bulletin, null, 'pas de bulletin');
  eq(s[1].altBas, null, 'altitude inconnue');
  eq(totalPages(feed), 1, 'pages');
  eq(parseStations({}).length, 0, 'flux vide');
});

test('station la plus proche, nom du domaine', () => {
  const s = parseStations(feed);
  const n = nearestStation(s, 44.934, 6.588);
  eq(n?.station.id, 'chantemerle', 'Chantemerle est la plus proche');
  eq(stationLabel(n!.station), 'Serre Chevalier', 'affichée sous le nom du domaine');
  eq(nearestStation(s, 45.9, 6.1), null, 'Annecy : aucune station de la liste à moins de 12 km');
});

test('bulletin périmé ignoré', () => {
  const [sc] = parseStations(feed);
  const releve = Date.parse('2026-12-20T07:30:00Z') / 1000;
  assert(freshBulletin(sc, releve + 3600) != null, 'bulletin du matin');
  eq(freshBulletin(sc, releve + 48 * 3600), null, 'bulletin de l’avant-veille');
});

test('adresse Open-Meteo : pied et sommet en une requête', () => {
  const u = weatherUrl(44.944, 6.567, 1200, 2800);
  assert(u.includes('latitude=44.944,44.944') && u.includes('elevation=1200,2800'), u);
  assert(u.includes('timeformat=unixtime') && u.includes('current=temperature_2m'), 'paramètres');
  const one = weatherUrl(44.9, 6.5, null, null);
  assert(!one.includes('elevation') && one.includes('latitude=44.9&'), one);
});

const NOW = 1_766_217_600; // une heure pile
const H = 3600;
const loc = (temp: number, elevation: number) => ({
  elevation,
  current: { temperature_2m: temp, apparent_temperature: temp - 5, weather_code: 0, wind_speed_10m: 12, wind_gusts_10m: 30, cloud_cover: 10 },
  hourly: {
    time: Array.from({ length: 30 }, (_, i) => NOW - 24 * H + i * 2 * H),
    temperature_2m: Array.from({ length: 30 }, (_, i) => temp + (i % 5)),
    weather_code: Array.from({ length: 30 }, () => 3),
    snowfall: Array.from({ length: 30 }, (_, i) => (i < 12 ? 1.5 : 0)),
    freezing_level_height: Array.from({ length: 30 }, () => 1420),
  },
  daily: {
    time: [NOW - 30 * H, NOW - 6 * H, NOW + 18 * H, NOW + 42 * H],
    weather_code: [71, 0, 3, 73],
    temperature_2m_max: [-2, -4, -5, -6],
    temperature_2m_min: [-9, -14, -12, -10],
    snowfall_sum: [8, 0, 0, 25],
    uv_index_max: [2, 5, 3, 1],
  },
});

test('lecture de la météo : pied, sommet, neige 24 h, isotherme', () => {
  const w = parseWeather([loc(-6, 1200), loc(-12, 2800)], NOW)!;
  assert(w, 'météo lue');
  eq(w.base.now.temp, -6, 'pied');
  eq(w.top?.now.temp, -12, 'sommet');
  eq(w.top?.elevation, 2800, 'altitude du sommet');
  near(w.snow24Cm ?? -1, 17, 0.5, 'neige fraîche : 11 pas de 1,5 cm dans les 24 dernières heures, arrondi');
  eq(w.freezingM, 1420, 'isotherme 0 °C');
  eq(w.days.length, 3, 'hier exclu');
  assert(w.hours.length > 0 && w.hours[0].t > NOW - H, 'heures à venir');
  const single = parseWeather(loc(-3, 1500), NOW)!;
  eq(single.top, null, 'un seul point');
  eq(parseWeather({ error: true }, NOW), null, 'réponse d’erreur');
});

test('ciel et températures en français', () => {
  eq(skyOf(0), 'sun', 'soleil');
  eq(skyOf(73), 'snow', 'neige');
  eq(skyOf(45), 'fog', 'brouillard');
  eq(skyLabel(0), 'Grand soleil', 'libellé');
  eq(fmtTemp(-6.4), '−6°', 'signe moins');
  eq(fmtTemp(-0.3), '0°', 'pas de « −0 »');
});
