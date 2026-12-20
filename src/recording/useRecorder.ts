import { useSyncExternalStore } from 'react';

import { getLiveAngle, getState, subscribe, subscribeLive } from './recorder';

export const useRecorder = () => useSyncExternalStore(subscribe, getState, getState);

/** Angle en direct, rafraîchi à chaque mesure de l'AirPod. */
export const useLiveAngle = () => useSyncExternalStore(subscribeLive, getLiveAngle, getLiveAngle);
