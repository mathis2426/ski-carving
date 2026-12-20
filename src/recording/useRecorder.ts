import { useSyncExternalStore } from 'react';

import { getState, subscribe } from './recorder';

export const useRecorder = () => useSyncExternalStore(subscribe, getState, getState);
