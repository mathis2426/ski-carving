/** Un échantillon de l'AirPod, horodaté en secondes (heure Unix). */
export type MotionSample = {
  t: number;
  /** Direction de la gravité dans le repère de l'écouteur (en g) */
  gx: number;
  gy: number;
  gz: number;
  /** Vitesse de rotation (rad/s) */
  rx: number;
  ry: number;
  rz: number;
  /** Accélération de l'utilisateur, gravité retirée (en g) */
  ax: number;
  ay: number;
  az: number;
};

/** Un point GPS, horodaté en secondes (heure Unix). */
export type GpsPoint = {
  t: number;
  lat: number;
  lon: number;
  /** Altitude en mètres (null si inconnue) */
  alt: number | null;
  /** Vitesse en m/s (null si inconnue) */
  speed: number | null;
  /** Précision horizontale en mètres */
  acc: number | null;
};

export type Side = 'left' | 'right';

export type Turn = {
  index: number;
  side: Side;
  start: number;
  end: number;
  /** Angle de carre maximal pendant le virage (degrés) */
  edge: number;
  /** Rotation de la chaussure pendant le virage (degrés, d'après le gyroscope) */
  heading: number;
  /**
   * Rotation attendue si le ski était parfaitement carvé (d'après l'angle de carre et la vitesse)
   * divisée par la rotation réelle de la chaussure. Proche de 1 = carvé, nettement plus petit = dérapé.
   */
  carveRatio: number | null;
  carved: boolean;
};

export type RunAnalysis = {
  index: number;
  start: number;
  end: number;
  durationS: number;
  turns: Turn[];
  turnCount: number;
  edgeAvg: number;
  edgeMax: number;
  carvedPct: number;
  edgeLeft: number;
  edgeRight: number;
  /** Virages par minute */
  rhythm: number;
  /** Coefficient de variation de la durée des virages (0 = parfaitement régulier) */
  rhythmCv: number;
  /** Fluidité des transitions, sur 10 */
  fluidity: number;
  jumps: number;
  maxAirtimeS: number;
  speedMaxKmh: number;
  speedAvgKmh: number;
  distanceKm: number;
  dropM: number;
  /** Score carving, sur 100 */
  score: number;
  advice: string[];
  /** true si l'AirPod n'a pas envoyé assez de données pendant la descente */
  missingMotion: boolean;
};

export type SessionSummary = {
  /** Pistes et remontées de la journée (absent pour les anciennes sorties, calculé ensuite) */
  day?: import('../pistes/types').DayInfo;
  id: string;
  startedAt: number;
  endedAt: number;
  place: string | null;
  runs: RunAnalysis[];
  score: number;
  turnCount: number;
  carvedPct: number;
  edgeAvg: number;
  edgeGap: number;
  speedMaxKmh: number;
  dropM: number;
};
