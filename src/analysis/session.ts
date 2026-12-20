import { GpsPoint, MotionSample, RunAnalysis, SessionSummary } from './types';
import { mean } from './math';
import { analyzeRun } from './run';
import { findRuns } from './segmentation';

export function summarize(id: string, startedAt: number, endedAt: number, place: string | null, runs: RunAnalysis[]): SessionSummary {
  const valid = runs.filter((r) => r.turnCount >= 3);
  const turns = runs.flatMap((r) => r.turns);
  const left = turns.filter((t) => t.side === 'left');
  const right = turns.filter((t) => t.side === 'right');
  const edgeL = mean(left.map((t) => t.edge));
  const edgeR = mean(right.map((t) => t.edge));
  return {
    id,
    startedAt,
    endedAt,
    place,
    runs,
    score: valid.length ? Math.round(mean(valid.map((r) => r.score))) : 0,
    turnCount: turns.length,
    carvedPct: turns.length ? Math.round((100 * turns.filter((t) => t.carved).length) / turns.length) : 0,
    edgeAvg: Math.round(mean(turns.map((t) => t.edge))),
    edgeGap: left.length && right.length ? Math.round(Math.abs(edgeL - edgeR)) : 0,
    speedMaxKmh: runs.length ? Math.max(...runs.map((r) => r.speedMaxKmh)) : 0,
    dropM: Math.round(runs.reduce((s, r) => s + r.dropM, 0)),
  };
}

export function analyzeSession(id: string, startedAt: number, endedAt: number, place: string | null, motion: MotionSample[], gps: GpsPoint[]): SessionSummary {
  const intervals = findRuns(gps);
  const runs = intervals.map(([a, b], i) => analyzeRun(i, motion, gps, a, b));
  return summarize(id, startedAt, endedAt, place, runs);
}

export type Level = { name: 'Verte' | 'Bleue' | 'Rouge' | 'Noire'; color: string; min: number; max: number };
export const LEVELS: Level[] = [
  { name: 'Verte', color: '#12B76A', min: 0, max: 40 },
  { name: 'Bleue', color: '#2E90FA', min: 40, max: 60 },
  { name: 'Rouge', color: '#F04438', min: 60, max: 80 },
  { name: 'Noire', color: '#0B0F14', min: 80, max: 100 },
];

/** Niveau d'après la moyenne des 3 dernières sorties. */
export function levelOf(sessions: SessionSummary[]): { level: Level; average: number; next: Level | null } {
  const scored = sessions.filter((s) => s.score > 0).sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  const average = scored.length ? Math.round(mean(scored.map((s) => s.score))) : 0;
  const idx = LEVELS.findIndex((l) => average >= l.min && average < l.max);
  const i = idx === -1 ? LEVELS.length - 1 : idx;
  return { level: LEVELS[i], average, next: LEVELS[i + 1] ?? null };
}
