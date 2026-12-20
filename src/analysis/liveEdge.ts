import { MotionSample } from './types';
import { Vec3, basisPerpendicular, deg, dot, unit } from './math';

/**
 * Angle de carre en direct, sur une référence FIXE :
 * - « ski à plat » = posture mesurée pendant la calibration (1,5 s immobile, skis à plat),
 * - axe de roulis = direction dans laquelle la chaussure s'est le plus inclinée depuis,
 *   orientée pour que « à droite » corresponde aux virages à droite.
 * Contrairement à une fenêtre glissante, l'angle ne revient pas tout seul vers 0
 * quand on reste incliné.
 */
export class LiveEdge {
  private calibStart: number | null = null;
  private calib: Vec3[] = [];
  private ref: Vec3 | null = null;
  private e1: Vec3 = [1, 0, 0];
  private e2: Vec3 = [0, 1, 0];
  private sxx = 0;
  private syy = 0;
  private sxy = 0;
  private corr = 0;
  private ema = 0;
  /** Dernier axe de roulis (dans la base e1, e2), pour garder la même orientation d'un échantillon à l'autre */
  private axis: [number, number] | null = null;
  /** Durée de la calibration (s) */
  static CALIB_S = 1.5;
  /** Corrélation inclinaison × lacet à partir de laquelle on sait de quel côté on penche */
  static SIDE_MIN = 1;

  /** Lance (ou relance) la calibration sur les prochains échantillons. */
  calibrate() {
    this.calibStart = null;
    this.calib = [];
    this.ref = null;
    this.sxx = this.syy = this.sxy = this.corr = this.ema = 0;
    this.axis = null;
  }

  get calibrating() {
    return this.ref == null;
  }

  /**
   * true quand le signe de l'angle est fiable (gauche / droite) : il faut avoir vu l'axe de roulis
   * et au moins un vrai virage. Avant, l'angle n'est qu'une inclinaison sans côté.
   */
  get sideKnown() {
    return this.ref != null && this.axis != null && Math.abs(this.corr) > LiveEdge.SIDE_MIN;
  }

  /** Ajoute un échantillon et renvoie l'angle actuel en degrés (positif à droite). */
  push(s: MotionSample): number {
    const g = unit([s.gx, s.gy, s.gz]);
    if (!this.ref) {
      if (this.calibStart == null) this.calibStart = s.t;
      this.calib.push(g);
      if (s.t - this.calibStart >= LiveEdge.CALIB_S && this.calib.length >= 10) {
        const n = this.calib.length;
        this.ref = unit([
          this.calib.reduce((a, v) => a + v[0], 0) / n,
          this.calib.reduce((a, v) => a + v[1], 0) / n,
          this.calib.reduce((a, v) => a + v[2], 0) / n,
        ]);
        [this.e1, this.e2] = basisPerpendicular(this.ref);
      }
      return 0;
    }
    const x = dot(g, this.e1);
    const y = dot(g, this.e2);
    this.sxx += x * x;
    this.syy += y * y;
    this.sxy += x * y;
    const spread = this.sxx + this.syy;
    let angle: number;
    if (spread < 0.5) {
      // Pas encore assez d'inclinaisons pour connaître l'axe : on affiche l'écart total.
      angle = deg(Math.acos(Math.max(-1, Math.min(1, dot(g, this.ref)))));
    } else {
      const a = 0.5 * Math.atan2(2 * this.sxy, this.sxx - this.syy);
      let ax = Math.cos(a);
      let ay = Math.sin(a);
      // L'axe principal n'a pas de sens : près de ±90° il bascule d'un côté à l'autre au gré du bruit,
      // ce qui inverserait le signe de l'angle. On garde l'orientation la plus proche de la précédente.
      if (this.axis && ax * this.axis[0] + ay * this.axis[1] < 0) {
        ax = -ax;
        ay = -ay;
      }
      this.axis = [ax, ay];
      const proj = x * ax + y * ay;
      // La gravité pointe vers le sol : rotation positive autour d'elle = virage à droite.
      const yaw = dot([s.rx, s.ry, s.rz], g);
      this.corr = this.corr * 0.999 + proj * yaw;
      angle = deg(Math.asin(Math.max(-1, Math.min(1, proj)))) * (this.corr < 0 ? -1 : 1);
    }
    this.ema = this.ema * 0.7 + angle * 0.3;
    return this.ema;
  }
}
