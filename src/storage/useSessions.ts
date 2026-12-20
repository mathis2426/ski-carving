import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { SessionSummary } from '../analysis/types';
import { recoverInterrupted } from './recovery';
import { listSessions, loadSession, onSessionsChanged } from './sessions';

/** Sorties enregistrées, rechargées à chaque fois que l'écran s'affiche ou qu'une sortie change. */
export function useSessions() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const reload = useCallback(() => {
    // Les sorties interrompues par un plantage sont récupérées avant la première lecture.
    recoverInterrupted()
      .catch(() => [])
      .then(listSessions)
      .then(setSessions)
      .catch(() => setSessions([]));
  }, []);
  useFocusEffect(reload);
  useEffect(() => onSessionsChanged(reload), [reload]);
  return sessions;
}

/** Sorties récupérées après un plantage, pendant ce lancement de l'app. */
export function useRecovered() {
  const [recovered, setRecovered] = useState<SessionSummary[]>([]);
  useEffect(() => {
    let alive = true;
    recoverInterrupted()
      .then((r) => alive && setRecovered(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return recovered;
}

export function useSession(id: string | undefined) {
  const [session, setSession] = useState<SessionSummary | null | undefined>(undefined);
  const reload = useCallback(() => {
    if (!id) return;
    loadSession(id).then(setSession).catch(() => setSession(null));
  }, [id]);
  useFocusEffect(reload);
  useEffect(() => onSessionsChanged(reload), [reload]);
  return session;
}
