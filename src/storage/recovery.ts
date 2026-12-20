import * as Location from 'expo-location';

import { SessionSummary } from '../analysis/types';
import { getState } from '../recording/recorder';
import { rebuildSummary } from './csv';
import { deleteSession, orphanSessions, saveSummary } from './sessions';

async function placeOf(gpsText: string): Promise<string | null> {
  // Premier point GPS lisible, sans relire tout le fichier.
  const line = gpsText.split('\n', 3)[1];
  const [, lat, lon] = (line ?? '').split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const [addr] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    return addr?.city ?? addr?.subregion ?? addr?.region ?? null;
  } catch {
    return null;
  }
}

async function recoverAll(): Promise<SessionSummary[]> {
  const out: SessionSummary[] = [];
  let orphans: ReturnType<typeof orphanSessions> = [];
  try {
    orphans = orphanSessions();
  } catch {
    return out;
  }
  for (const o of orphans) {
    // Jamais la sortie en cours d'enregistrement.
    if (o.id === getState().sessionId) continue;
    try {
      const motionText = o.motion ? await o.motion.text() : '';
      const gpsText = o.gps ? await o.gps.text() : '';
      const summary = rebuildSummary(o.id, motionText, gpsText, await placeOf(gpsText));
      if (!summary) {
        // Fichiers vides (plantage juste après « Démarrer ») : rien à récupérer.
        deleteSession(o.id);
        continue;
      }
      await saveSummary(summary);
      out.push(summary);
    } catch {
      // On réessaiera au prochain lancement.
    }
  }
  return out;
}

let once: Promise<SessionSummary[]> | null = null;

/** Récupère (une seule fois par lancement) les sorties interrompues par un plantage. */
export const recoverInterrupted = () => (once ??= recoverAll());
