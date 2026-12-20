/**
 * Convertit l'horodatage CoreMotion (secondes depuis le démarrage de l'iPhone, qui s'arrête
 * pendant la mise en veille) en heure Unix, pour l'aligner sur le GPS.
 *
 * Décalage = heure murale − horodatage. Chaque échantillon arrive avec un peu de retard, donc le
 * plus petit décalage observé est le plus juste. Un saut vers le haut de plus de `jumpS` secondes
 * signifie que l'horloge du capteur s'est arrêtée (veille) ou que l'heure a changé : on repart de là.
 */
export function createMotionClock(jumpS = 2) {
  let offset: number | null = null;
  return {
    toUnix(timestamp: number, wallNow: number): number {
      const candidate = wallNow - timestamp;
      if (offset == null || candidate < offset || candidate - offset > jumpS) offset = candidate;
      return timestamp + offset;
    },
    reset() {
      offset = null;
    },
  };
}
