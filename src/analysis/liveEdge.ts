import { MotionSample } from './types';
import { Vec3, basisPerpendicular, deg, dot, unit } from './math';

export type CalibStep = 'flat' | 'tilt' | 'ready';

/**
 * Angle de carre en direct, sur une référence FIXE, calibrée en deux temps :
 *  1. « flat » : 1,5 s immobile, ski à plat → direction de la gravité « à plat » ;
 *  2. « tilt » : on penche le pied vers la DROITE → l'axe de roulis ET le côté droit sont fixés.
 * L'angle est ensuite la rotation autour de cet axe uniquement (la flexion avant/arrière de la
 * cheville est ignorée), positif à droite, et ne dérive pas quand on reste incliné.
 *
 * Secours : si le geste n'est pas fait dans les TILT_TIMEOUT_S secondes, on repasse à l'ancienne
 * méthode automatique (axe appris, côté deviné à partir de la rotation pendant les virages).
 */
export class LiveEdge {
  private step: CalibStep = 'flat';
  private calibStart: number | null = null;
  private calib: Vec3[] = [];
  private ref: Vec3 | null = null;
  private tiltStart: number | null = null;
  private tiltSince: number | null = null;
  private tiltSum: Vec3 = [0, 0, 0];
  /** Axe « vers la droite » (unitaire, perpendiculaire à ref) une fois le geste fait */
  private right: Vec3 | null = null;
  // --- mode automatique de secours
  private auto = false;
  private e1: Vec3 = [1, 0, 0];
  private e2: Vec3 = [0, 1, 0];
  private sxx = 0;
  private syy = 0;
  private sxy = 0;
  private corr = 0;
  private axis: [number, number] | null = null;
  private ema = 0;

  /** Durée de l'étape « à plat » (s) */
  static CALIB_S = 1.5;
  /** Inclinaison à dépasser pour valider le geste « penche à droite » (degrés) */
  static TILT_MIN_DEG = 15;
  /** Durée pendant laquelle l'inclinaison doit être tenue (s) */
  static TILT_HOLD_S = 0.4;
  /** Sans geste au bout de ce délai, on passe en mode automatique (s) */
  static TILT_TIMEOUT_S = 20;
  /** Mode automatique : corrélation inclinaison × lacet à partir de laquelle on connaît le côté */
  static SIDE_MIN = 1;
  /** Lissage (part de la nouvelle mesure) : léger, pour rester réactif à 25 Hz */
  static SMOOTH = 0.5;

  /** Lance (ou relance) la calibration complète. */
  calibrate() {
    this.step = 'flat';
    this.calibStart = null;
    this.calib = [];
    this.ref = null;
    this.tiltStart = this.tiltSince = null;
    this.tiltSum = [0, 0, 0];
    this.right = null;
    this.auto = false;
    this.sxx = this.syy = this.sxy = this.corr = this.ema = 0;
    this.axis = null;
  }

  /** Étape de calibration en cours ('ready' une fois terminée). */
  get calibStep(): CalibStep {
    return this.step;
  }

  get calibrating() {
    return this.step !== 'ready';
  }

  /** true si la calibration a basculé en mode automatique faute de geste. */
  get autoMode() {
    return this.auto;
  }

  /** true quand le signe de l'angle (gauche / droite) est fiable. */
  get sideKnown() {
    if (this.step !== 'ready') return false;
    if (!this.auto) return true;
    return this.axis != null && Math.abs(this.corr) > LiveEdge.SIDE_MIN;
  }

  /** Ajoute un échantillon et renvoie l'angle actuel en degrés (positif à droite). */
  push(s: MotionSample): number {
    const g = unit([s.gx, s.gy, s.gz]);
    if (this.step === 'flat') {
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
        this.step = 'tilt';
        this.tiltStart = s.t;
      }
      return 0;
    }
    const ref = this.ref as Vec3;
    if (this.step === 'tilt') {
      const tilt = deg(Math.acos(Math.max(-1, Math.min(1, dot(g, ref)))));
      if (tilt >= LiveEdge.TILT_MIN_DEG) {
        if (this.tiltSince == null) {
          this.tiltSince = s.t;
          this.tiltSum = [0, 0, 0];
        }
        const c = dot(g, ref);
        this.tiltSum = [this.tiltSum[0] + g[0] - c * ref[0], this.tiltSum[1] + g[1] - c * ref[1], this.tiltSum[2] + g[2] - c * ref[2]];
        if (s.t - this.tiltSince >= LiveEdge.TILT_HOLD_S) {
          this.right = unit(this.tiltSum);
          this.step = 'ready';
        }
      } else {
        this.tiltSince = null;
      }
      if (this.step === 'tilt' && s.t - (this.tiltStart as number) >= LiveEdge.TILT_TIMEOUT_S) {
        this.auto = true;
        this.step = 'ready';
      }
      if (this.step === 'tilt') return this.smooth(tilt);
    }
    if (!this.auto) {
      const right = this.right as Vec3;
      // Rotation autour de l'axe de roulis seulement : la composante avant/arrière est ignorée.
      return this.smooth(deg(Math.atan2(dot(g, right), dot(g, ref))));
    }
    return this.smooth(this.autoAngle(g, s, ref));
  }

  private smooth(angle: number) {
    this.ema = this.ema + (angle - this.ema) * LiveEdge.SMOOTH;
    return this.ema;
  }

  /** Ancienne méthode : axe = direction de plus grande inclinaison, côté deviné avec le lacet. */
  private autoAngle(g: Vec3, s: MotionSample, ref: Vec3) {
    const x = dot(g, this.e1);
    const y = dot(g, this.e2);
    this.sxx += x * x;
    this.syy += y * y;
    this.sxy += x * y;
    if (this.sxx + this.syy < 0.5) return deg(Math.acos(Math.max(-1, Math.min(1, dot(g, ref)))));
    const a = 0.5 * Math.atan2(2 * this.sxy, this.sxx - this.syy);
    let ax = Math.cos(a);
    let ay = Math.sin(a);
    if (this.axis && ax * this.axis[0] + ay * this.axis[1] < 0) {
      ax = -ax;
      ay = -ay;
    }
    this.axis = [ax, ay];
    const proj = x * ax + y * ay;
    const yaw = dot([s.rx, s.ry, s.rz], g);
    this.corr = this.corr * 0.999 + proj * yaw;
    return deg(Math.asin(Math.max(-1, Math.min(1, proj)))) * (this.corr < 0 ? -1 : 1);
  }
}
