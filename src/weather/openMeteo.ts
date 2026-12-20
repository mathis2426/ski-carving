/**
 * Météo des stations : prévisions Météo-France (AROME) et autres modèles via Open-Meteo,
 * gratuit sans clé pour un usage personnel, licence CC BY 4.0. TypeScript pur, testable sans iPhone.
 */

export type Sky = 'sun' | 'partly' | 'cloud' | 'fog' | 'snow' | 'rain' | 'storm';

export type Now = {
  temp: number;
  feels: number | null;
  code: number;
  wind: number | null;
  gusts: number | null;
  cloud: number | null;
};

export type Hour = { t: number; temp: number; code: number; snowCm: number | null };
export type Day = { t: number; code: number; min: number; max: number; snowCm: number | null; uv: number | null };

export type Weather = {
  /** Secondes Unix */
  fetchedAt: number;
  base: { elevation: number; now: Now };
  top: { elevation: number; now: Now } | null;
  /** Isotherme 0 °C de l'heure en cours (m), null si inconnu */
  freezingM: number | null;
  /** Neige fraîche des dernières 24 h (cm) */
  snow24Cm: number | null;
  hours: Hour[];
  days: Day[];
};

const CURRENT = 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,cloud_cover';

/** Adresse de la requête : un point au pied et (si connu) un au sommet de la station. */
export function weatherUrl(lat: number, lon: number, altBas: number | null, altSommet: number | null): string {
  const two = altBas != null && altSommet != null && altSommet - altBas >= 200;
  const q = new URLSearchParams({
    latitude: two ? `${lat},${lat}` : `${lat}`,
    longitude: two ? `${lon},${lon}` : `${lon}`,
    current: CURRENT,
    hourly: 'temperature_2m,weather_code,snowfall,freezing_level_height',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,uv_index_max',
    timezone: 'auto',
    timeformat: 'unixtime',
    forecast_days: '4',
    past_days: '1',
  });
  if (two) q.set('elevation', `${altBas},${altSommet}`);
  else if (altBas != null) q.set('elevation', `${altBas}`);
  return `https://api.open-meteo.com/v1/forecast?${q.toString().replace(/%2C/g, ',')}`;
}

type Loc = {
  elevation?: number;
  current?: Record<string, number>;
  hourly?: Record<string, (number | null)[]>;
  daily?: Record<string, (number | null)[]>;
};

const n = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

function parseNow(c: Record<string, number> | undefined): Now | null {
  if (!c) return null;
  const temp = n(c.temperature_2m);
  const code = n(c.weather_code);
  if (temp == null || code == null) return null;
  return { temp, feels: n(c.apparent_temperature), code, wind: n(c.wind_speed_10m), gusts: n(c.wind_gusts_10m), cloud: n(c.cloud_cover) };
}

/** Lit la réponse d'Open-Meteo (un objet, ou une liste pour pied + sommet). */
export function parseWeather(json: unknown, nowS: number): Weather | null {
  const locs: Loc[] = Array.isArray(json) ? json : json && typeof json === 'object' ? [json as Loc] : [];
  const base = locs[0];
  const baseNow = parseNow(base?.current);
  if (!base || !baseNow) return null;
  const topLoc = locs[1];
  const topNow = parseNow(topLoc?.current);

  const ht = base.hourly?.time ?? [];
  const hours: Hour[] = [];
  let freezingM: number | null = null;
  let snow24 = 0;
  let snowKnown = false;
  for (let i = 0; i < ht.length; i++) {
    const t = n(ht[i]);
    if (t == null) continue;
    const snow = n(base.hourly?.snowfall?.[i]);
    if (t <= nowS && t > nowS - 24 * 3600 && snow != null) {
      snow24 += snow;
      snowKnown = true;
    }
    if (t <= nowS && t > nowS - 3600) freezingM = n(base.hourly?.freezing_level_height?.[i]) ?? freezingM;
    if (t > nowS - 3600 && hours.length < 8) {
      const temp = n(base.hourly?.temperature_2m?.[i]);
      const code = n(base.hourly?.weather_code?.[i]);
      if (temp != null && code != null) hours.push({ t, temp, code, snowCm: snow });
    }
  }

  const dt = base.daily?.time ?? [];
  const days: Day[] = [];
  for (let i = 0; i < dt.length; i++) {
    const t = n(dt[i]);
    const code = n(base.daily?.weather_code?.[i]);
    const min = n(base.daily?.temperature_2m_min?.[i]);
    const max = n(base.daily?.temperature_2m_max?.[i]);
    if (t == null || code == null || min == null || max == null) continue;
    // Le jour d'hier (past_days=1) ne sert qu'au cumul de neige.
    if (t + 24 * 3600 <= nowS) continue;
    days.push({ t, code, min, max, snowCm: n(base.daily?.snowfall_sum?.[i]), uv: n(base.daily?.uv_index_max?.[i]) });
  }

  return {
    fetchedAt: nowS,
    base: { elevation: n(base.elevation) ?? 0, now: baseNow },
    top: topLoc && topNow ? { elevation: n(topLoc.elevation) ?? 0, now: topNow } : null,
    freezingM,
    snow24Cm: snowKnown ? Math.round(snow24) : null,
    hours,
    days,
  };
}

/** Ciel d'après le code météo OMM (WMO) d'Open-Meteo. */
export function skyOf(code: number): Sky {
  if (code <= 1) return 'sun';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'rain';
}

const LABELS: Record<number, string> = {
  0: 'Grand soleil',
  1: 'Plutôt ensoleillé',
  2: 'Éclaircies',
  3: 'Couvert',
  45: 'Brouillard',
  48: 'Brouillard givrant',
  51: 'Bruine',
  53: 'Bruine',
  55: 'Bruine forte',
  56: 'Bruine verglaçante',
  57: 'Bruine verglaçante',
  61: 'Pluie faible',
  63: 'Pluie',
  65: 'Forte pluie',
  66: 'Pluie verglaçante',
  67: 'Pluie verglaçante',
  71: 'Neige faible',
  73: 'Neige',
  75: 'Forte neige',
  77: 'Grains de neige',
  80: 'Averses',
  81: 'Averses',
  82: 'Fortes averses',
  85: 'Averses de neige',
  86: 'Fortes averses de neige',
  95: 'Orage',
  96: 'Orage avec grêle',
  99: 'Orage avec grêle',
};

export const skyLabel = (code: number) => LABELS[code] ?? 'Temps variable';

/** Température arrondie, avec le vrai signe moins : « −6° ». */
export const fmtTemp = (t: number) => {
  const r = Math.round(t);
  return `${r < 0 ? '−' : ''}${Math.abs(r)}°`;
};
