import * as Location from 'expo-location';

import { SessionSummary } from '../analysis/types';
import { getState } from '../recording/recorder';
import { firstGpsPoint, recoverOrphans } from './recoverCore';
import { deleteSession, hasSummary, orphanSessions, saveSummary } from './sessions';

async function placeOf(gpsText: string): Promise<string | null> {
  const p = firstGpsPoint(gpsText);
  if (!p) return null;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const [addr] = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lon });
    return addr?.city ?? addr?.subregion ?? addr?.region ?? null;
  } catch {
    return null;
  }
}

const recoverAll = (): Promise<SessionSummary[]> =>
  recoverOrphans({
    orphans: () =>
      orphanSessions().map((o) => ({
        id: o.id,
        read: async () => ({ motion: o.motion ? await o.motion.text() : '', gps: o.gps ? await o.gps.text() : '' }),
      })),
    // Jamais la sortie en cours d'enregistrement (ni en pause, ni en cours de sauvegarde).
    isActive: (id) => id === getState().sessionId,
    hasSummary,
    placeOf,
    save: saveSummary,
    remove: deleteSession,
  });

let once: Promise<SessionSummary[]> | null = null;

/** Récupère (une seule fois par lancement) les sorties interrompues par un plantage. */
export const recoverInterrupted = () => (once ??= recoverAll());
