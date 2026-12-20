/** Couleur d'une piste, à la française. */
export type Couleur = 'verte' | 'bleue' | 'rouge' | 'noire' | 'inconnue';

/** Point [latitude, longitude]. */
export type LatLon = [number, number];

export type Piste = {
  /** Identifiant OpenStreetMap (« w123 » pour un chemin, « r456 » pour une relation) */
  id: string;
  name: string | null;
  color: Couleur;
  /** Tracé de la piste (une ligne, ou le contour d'une piste dessinée en surface) */
  line: LatLon[];
  /** true si la piste est dessinée comme une surface fermée (on est dessus si on est dedans) */
  area: boolean;
};

export type Lift = {
  id: string;
  name: string | null;
  /** Valeur OSM « aerialway » : chair_lift, gondola, drag_lift… */
  kind: string;
  line: LatLon[];
};

/** Pistes et remontées autour d'un point, téléchargées depuis OpenStreetMap. */
export type SkiMap = {
  v: 1;
  center: { lat: number; lon: number };
  radiusM: number;
  /** Secondes Unix */
  fetchedAt: number;
  pistes: Piste[];
  lifts: Lift[];
};

/** Morceau d'une descente passé sur une même piste. */
export type DaySegment = {
  /** Clé de la piste (même piste d'une sortie à l'autre), null = hors piste reconnue */
  key: string | null;
  name: string | null;
  color: Couleur;
  start: number;
  end: number;
  distanceM: number;
};

export type DayRun = {
  /** Indice de la descente dans SessionSummary.runs */
  run: number;
  start: number;
  end: number;
  segments: DaySegment[];
  /** Piste principale (la plus longue parcourue), null si aucune reconnue */
  key: string | null;
  name: string | null;
  color: Couleur;
};

export type DayLift = {
  start: number;
  end: number;
  name: string | null;
  kind: string | null;
};

/** Ce que tu as fait dans la journée, piste par piste. */
export type DayInfo = {
  v: 1;
  /** Nom de la station (SkiRadar), null si inconnue */
  station: string | null;
  /** Premier point GPS de la journée */
  center: { lat: number; lon: number } | null;
  /**
   * 'ok' : pistes reconnues ; 'no-map' : carte des pistes pas encore téléchargée (on réessaiera) ;
   * 'no-pistes' : aucune piste connue autour ; 'no-gps' : aucun point GPS enregistré
   */
  status: 'ok' | 'no-map' | 'no-pistes' | 'no-gps';
  computedAt: number;
  runs: DayRun[];
  lifts: DayLift[];
  /** Mètres parcourus par couleur */
  metersByColor: Record<Couleur, number>;
  /** Clés des pistes faites (sans doublon) */
  pisteKeys: string[];
};
