import { RunAnalysis } from './analysis/types';
import { fmtDate, fmtDuration } from './theme';

/** Résumé texte d'une descente, à partager (Messages, WhatsApp…). */
export function runShareText(r: RunAnalysis, place: string | null | undefined, runNumber: number): string {
  const where = [place, fmtDate(r.start)].filter(Boolean).join(', ');
  const lines = [
    `Ski Carving · Descente ${runNumber}${where ? ` · ${where}` : ''}`,
    `Score carving : ${r.score}/100`,
  ];
  if (r.turnCount > 0) {
    lines.push(`Carre gauche ${Math.round(r.edgeLeft)}° · droite ${Math.round(r.edgeRight)}°`);
    lines.push(`Virages carvés : ${r.carvedPct} % (${r.turnCount} virage${r.turnCount > 1 ? 's' : ''})`);
  }
  lines.push(`Vitesse max : ${Math.round(r.speedMaxKmh)} km/h · durée ${fmtDuration(r.durationS)}`);
  if (r.advice[0]) lines.push(`Conseil : ${r.advice[0]}`);
  return lines.join('\n');
}
