import { GpsPoint, SessionSummary } from '../analysis/types';
import { stationNear } from '../conditions/store';
import { stationLabel } from '../stations/skiradar';
import { loadGps, loadSession, saveSummary } from '../storage/sessions';
import { ensureMap } from './mapStore';
import { analyzeDay, dayWithoutMap } from './match';
import { DayInfo } from './types';

const running = new Map<string, Promise<DayInfo | null>>();

/**
 * Reconnaît les pistes d'une sortie et l'enregistre dans son résumé.
 * Sans réseau ni carte déjà téléchargée, la journée est marquée « no-map » : on réessaiera plus tard.
 */
export function identifyDay(id: string, gpsGiven?: GpsPoint[]): Promise<DayInfo | null> {
  const r = running.get(id);
  if (r) return r;
  const p = (async () => {
    const gps = gpsGiven ?? (await loadGps(id));
    const summary = await loadSession(id);
    if (!summary) return null;
    if (!gps.length) {
      // Aucun point GPS : rien à identifier, et inutile de réessayer.
      const day = dayWithoutMap(gps, summary.place, 'no-gps', Date.now() / 1000);
      await saveSummary({ ...summary, day });
      return day;
    }
    const first = gps[0];
    const station = await stationNear(first.lat, first.lon).catch(() => null);
    const name = station ? stationLabel(station) : summary.place;
    const map = await ensureMap(first.lat, first.lon).catch(() => null);
    const now = Date.now() / 1000;
    const day = map ? analyzeDay(gps, summary.runs, map, name, now) : dayWithoutMap(gps, name, 'no-map', now);
    // Le résumé a pu changer pendant le calcul (lieu renommé, sortie supprimée) : on relit avant d'écrire,
    // et on ne recrée jamais une sortie supprimée entre-temps.
    const latest = await loadSession(id);
    if (!latest) return null;
    await saveSummary({ ...latest, day });
    return day;
  })()
    .catch(() => null)
    .finally(() => running.delete(id));
  running.set(id, p);
  return p;
}

/** true s'il faut (re)lancer la reconnaissance des pistes pour cette sortie. */
export const needsDay = (s: SessionSummary) => !s.day || s.day.status === 'no-map';
