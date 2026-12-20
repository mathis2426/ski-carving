import CoreMotion
import ExpoModulesCore

/// Expose CMHeadphoneMotionManager (capteurs des AirPods) à JavaScript.
/// Événements :
///  - onMotion     : un échantillon de mouvement (~25 Hz d'après Apple)
///  - onConnection : l'écouteur s'est connecté / déconnecté
///  - onError      : erreur renvoyée par CoreMotion
public class HeadphoneMotionModule: Module {
  private let manager = CMHeadphoneMotionManager()
  private let connectionDelegate = ConnectionDelegate()
  private let queue: OperationQueue = {
    let q = OperationQueue()
    q.name = "headphone-motion"
    q.maxConcurrentOperationCount = 1
    return q
  }()

  public func definition() -> ModuleDefinition {
    Name("HeadphoneMotion")

    Events("onMotion", "onConnection", "onError")

    OnCreate {
      self.connectionDelegate.onChange = { [weak self] connected in
        self?.sendEvent("onConnection", ["connected": connected])
      }
      self.manager.delegate = self.connectionDelegate
    }

    Function("isAvailable") { () -> Bool in
      return self.manager.isDeviceMotionAvailable
    }

    Function("isActive") { () -> Bool in
      return self.manager.isDeviceMotionActive
    }

    Function("authorizationStatus") { () -> String in
      switch CMHeadphoneMotionManager.authorizationStatus() {
      case .authorized: return "authorized"
      case .denied: return "denied"
      case .restricted: return "restricted"
      case .notDetermined: return "notDetermined"
      @unknown default: return "unknown"
      }
    }

    Function("start") {
      guard self.manager.isDeviceMotionAvailable else {
        self.sendEvent("onError", ["message": "Capteurs de mouvement des écouteurs indisponibles sur cet iPhone"])
        return
      }
      if self.manager.isDeviceMotionActive { return }
      self.manager.startDeviceMotionUpdates(to: self.queue) { [weak self] motion, error in
        guard let self = self else { return }
        if let error = error {
          self.sendEvent("onError", ["message": error.localizedDescription])
          return
        }
        guard let m = motion else { return }
        self.sendEvent("onMotion", HeadphoneMotionModule.serialize(m))
      }
    }

    Function("stop") {
      self.manager.stopDeviceMotionUpdates()
    }

    OnDestroy {
      self.manager.stopDeviceMotionUpdates()
    }
  }

  // MARK: - Sérialisation

  private static func serialize(_ m: CMDeviceMotion) -> [String: Any] {
    var location = "default"
    switch m.sensorLocation {
    case .headphoneLeft: location = "left"
    case .headphoneRight: location = "right"
    default: location = "default"
    }
    let q = m.attitude.quaternion
    return [
      "timestamp": m.timestamp,
      "sensorLocation": location,
      "roll": m.attitude.roll,
      "pitch": m.attitude.pitch,
      "yaw": m.attitude.yaw,
      "qx": q.x, "qy": q.y, "qz": q.z, "qw": q.w,
      "rotX": m.rotationRate.x, "rotY": m.rotationRate.y, "rotZ": m.rotationRate.z,
      "accX": m.userAcceleration.x, "accY": m.userAcceleration.y, "accZ": m.userAcceleration.z,
      "gravX": m.gravity.x, "gravY": m.gravity.y, "gravZ": m.gravity.z,
    ]
  }
}

/// Le délégué CoreMotion doit être un NSObject : on le sépare du module.
final class ConnectionDelegate: NSObject, CMHeadphoneMotionManagerDelegate {
  var onChange: ((Bool) -> Void)?

  func headphoneMotionManagerDidConnect(_ manager: CMHeadphoneMotionManager) {
    onChange?(true)
  }

  func headphoneMotionManagerDidDisconnect(_ manager: CMHeadphoneMotionManager) {
    onChange?(false)
  }
}
