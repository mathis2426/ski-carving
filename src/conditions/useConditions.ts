import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { Bulletin, Station, freshBulletin } from '../stations/skiradar';
import { Weather } from '../weather/openMeteo';
import { currentPosition, getStations, getWeather, stationNear } from './store';

export type Conditions = {
  /** loading : en cours ; no-location : localisation refusée ; no-station : aucune station à moins de 12 km */
  status: 'loading' | 'no-location' | 'no-station' | 'ok';
  station: Station | null;
  weather: Weather | null;
  /** Bulletin du jour de la station (null s'il est trop vieux ou absent) */
  bulletin: Bulletin | null;
  /** Point utilisé : la position actuelle, ou le début de la dernière sortie */
  fromLastSession: boolean;
};

let last: Conditions | null = null;

/**
 * Station où tu es (ou de ta dernière sortie si la localisation n'est pas disponible),
 * avec sa météo et son bulletin. Rafraîchi à chaque affichage de l'écran.
 */
export function useConditions(fallback: { lat: number; lon: number } | null, ready = true) {
  const [c, setC] = useState<Conditions>(last ?? { status: 'loading', station: null, weather: null, bulletin: null, fromLastSession: false });
  const fbLat = fallback?.lat;
  const fbLon = fallback?.lon;
  // Seule la dernière demande compte : une réponse plus ancienne arrivée après ne l'écrase pas.
  const reqId = useRef(0);

  const load = useCallback(async (force = false) => {
    // Tant que les sorties ne sont pas lues, on ne connaît pas le lieu de repli : pas de « no-location » trompeur.
    if (!ready) return;
    const id = ++reqId.current;
    const apply = (next: Conditions) => {
      if (id === reqId.current) setC((last = next));
    };
    const here = await currentPosition();
    const p = here ?? (fbLat != null && fbLon != null ? { lat: fbLat, lon: fbLon } : null);
    if (!p) {
      apply({ status: 'no-location', station: null, weather: null, bulletin: null, fromLastSession: false });
      return;
    }
    if (force) await getStations(true);
    const station = await stationNear(p.lat, p.lon).catch(() => null);
    if (!station) {
      apply({ status: 'no-station', station: null, weather: null, bulletin: null, fromLastSession: !here });
      return;
    }
    const weather = await getWeather(station, force).catch(() => null);
    apply({ status: 'ok', station, weather, bulletin: freshBulletin(station, Date.now() / 1000), fromLastSession: !here });
  }, [fbLat, fbLon, ready]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const refresh = useCallback(() => load(true).catch(() => undefined), [load]);
  return { ...c, refresh };
}
