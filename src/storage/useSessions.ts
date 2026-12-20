import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { SessionSummary } from '../analysis/types';
import { listSessions, loadSession } from './sessions';

/** Sorties enregistrées, rechargées à chaque fois que l'écran s'affiche. */
export function useSessions() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      listSessions().then(setSessions).catch(() => setSessions([]));
    }, []),
  );
  return sessions;
}

export function useSession(id: string | undefined) {
  const [session, setSession] = useState<SessionSummary | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      loadSession(id).then(setSession).catch(() => setSession(null));
    }, [id]),
  );
  return session;
}
