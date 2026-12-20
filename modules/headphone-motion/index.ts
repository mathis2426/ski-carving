import { NativeModule, requireOptionalNativeModule } from 'expo';

export type SensorLocation = 'left' | 'right' | 'default';

/** Un échantillon de mouvement de l'écouteur (unités CoreMotion). */
export type HeadphoneMotionSample = {
  /** Secondes depuis le démarrage de l'iPhone */
  timestamp: number;
  sensorLocation: SensorLocation;
  /** Attitude en radians */
  roll: number;
  pitch: number;
  yaw: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** Vitesse de rotation en rad/s */
  rotX: number;
  rotY: number;
  rotZ: number;
  /** Accélération de l'utilisateur en g (gravité retirée) */
  accX: number;
  accY: number;
  accZ: number;
  /** Direction de la gravité en g */
  gravX: number;
  gravY: number;
  gravZ: number;
};

export type AuthorizationStatus = 'authorized' | 'denied' | 'restricted' | 'notDetermined' | 'unknown';

type Events = {
  onMotion(sample: HeadphoneMotionSample): void;
  onConnection(event: { connected: boolean }): void;
  onError(event: { message: string }): void;
};

declare class HeadphoneMotionModuleType extends NativeModule<Events> {
  isAvailable(): boolean;
  isActive(): boolean;
  authorizationStatus(): AuthorizationStatus;
  start(): void;
  stop(): void;
}

/**
 * null quand le module natif n'est pas présent (Expo Go, web, Android) :
 * l'app affiche alors un message au lieu de planter.
 */
const HeadphoneMotion = requireOptionalNativeModule<HeadphoneMotionModuleType>('HeadphoneMotion');

export default HeadphoneMotion;
