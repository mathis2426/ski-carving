import { SessionSummary } from '../analysis/types';
import { rebuildSummary } from './csv';

/**
 * Boucle de récupération des sorties interrompues, sans accès direct aux fichiers
 * (TypeScript pur, testable sans iPhone). Les accès disque sont fournis par `deps`.
 */
export type Orphan = { id: string; read: () => Promise<{ motion: string; gps: string }> };

export type RecoverDeps = {
  orphans: () => Orphan[];
  /** true pour la sortie en cours d'enregistrement (ou en pause, ou en cours de sauvegarde) */
  isActive: (id: string) => boolean;
  /** true si la sortie a (entre-temps) un summary.json */
  hasSummary: (id: string) => boolean;
  placeOf: (gpsText: string) => Promise<string | null>;
  save: (s: SessionSummary) => Promise<void>;
  remove: (id: string) => void;
};

/** Premier point GPS (latitude, longitude) d'un gps.csv, sans relire tout le fichier. */
export function firstGpsPoint(gpsText: string): { lat: number; lon: number } | null {
  const line = gpsText.split('\n', 3)[1];
  const [, lat, lon] = (line ?? '').split(',').map((v) => (v === '' ? NaN : Number(v)));
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

export async function recoverOrphans(d: RecoverDeps): Promise<SessionSummary[]> {
  const out: SessionSummary[] = [];
  let orphans: Orphan[] = [];
  try {
    orphans = d.orphans();
  } catch {
    return out;
  }
  // Ne jamais toucher une sortie en cours, ni une sortie sauvegardée normalement pendant la récupération
  // (la liste a été lue avant : une session a pu démarrer ou se terminer depuis).
  const untouchable = (id: string) => d.isActive(id) || d.hasSummary(id);
  for (const o of orphans) {
    if (untouchable(o.id)) continue;
    try {
      const { motion, gps } = await o.read();
      const place = await d.placeOf(gps);
      const summary = rebuildSummary(o.id, motion, gps, place);
      if (untouchable(o.id)) continue;
      if (!summary) {
        // Fichiers vides (plantage juste après « Démarrer ») : rien à récupérer.
        d.remove(o.id);
        continue;
      }
      await d.save(summary);
      out.push(summary);
    } catch {
      // On réessaiera au prochain lancement.
    }
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}
