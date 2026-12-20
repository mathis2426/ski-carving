export const C = {
  bg: '#08101C',
  sky: '#0B1A2E',
  card: '#12203A',
  cardDeep: '#0B1A2E',
  ridgeBack: '#1B2B45',
  ridgeFront: '#23395A',
  ridgeHigh: '#2E4A70',
  snow: '#D5DFEA',
  snowBright: '#E8EEF5',
  text: '#F2F4F7',
  textSoft: '#D3DCE8',
  muted: '#B9C6D8',
  label: '#8FA3BF',
  line: '#46607F',
  accent: '#5CC8FF',
  accentDeep: '#0B2638',
  danger: '#F97066',
  good: '#4ADE80',
  /** Tracé sur la neige (lisible au soleil) */
  traceCarved: '#0369A1',
  traceSkid: '#C2410C',
  tree: '#1F3B34',
};

export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  display: 'SpaceGrotesk_700Bold',
};

export const sideFr = (s: 'left' | 'right') => (s === 'left' ? 'gauche' : 'droite');

export const fmtDate = (unixS: number) =>
  new Date(unixS * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export const fmtTime = (unixS: number) =>
  new Date(unixS * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');

export const fmtDuration = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
};

export const fmtNum = (x: number, d = 0) => x.toFixed(d).replace('.', ',');

/** Nom de lieu saisi à la main : espaces normalisés, 40 caractères max, null si vide. */
export const cleanPlace = (place: string) => place.trim().replace(/\s+/g, ' ').slice(0, 40).trim() || null;

/** Couleurs des pistes (losanges, tracés) ; la noire a un liseré clair sur fond sombre. */
export const PISTE: Record<'verte' | 'bleue' | 'rouge' | 'noire' | 'inconnue', string> = {
  verte: '#12B76A',
  bleue: '#2E90FA',
  rouge: '#F04438',
  noire: '#0B0F14',
  inconnue: '#46607F',
};

/** Couleurs des pistes dessinées sur la neige (carte de la journée). */
export const PISTE_ON_SNOW: Record<'verte' | 'bleue' | 'rouge' | 'noire' | 'inconnue', string> = {
  verte: '#16A34A',
  bleue: '#2563EB',
  rouge: '#DC2626',
  noire: '#111827',
  inconnue: '#64748B',
};

export const pisteFr = (c: 'verte' | 'bleue' | 'rouge' | 'noire' | 'inconnue') => (c === 'inconnue' ? 'piste' : `piste ${c}`);

/** Distance lisible : « 850 m », « 2,1 km ». */
export const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${fmtNum(m / 1000, 1)} km`);
