import ExpoModulesCore

/// What CarPlay changed, for JavaScript: `session` when it replaced the queue
/// or its order (the stored session and the native keys of its entries).
/// JavaScript: `src/features/player/car-play.ts`. CarPlay's writes to the
/// library reach JavaScript through `SynqLibrary`'s `change` event now;
/// `library` stays declared for JavaScript that still listens to it.
public final class SynqCarPlayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SynqCarPlay")

    Events("session", "library")

    // While JavaScript listens, it saves the session itself.
    OnStartObserving("session") {
      let module = ModuleBox(self)
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          let player = CarPlayPlayer.shared
          player.javaScriptAttached = true
          player.emit = { [weak module = module.value] name, body in
            module?.sendEvent(name, body)
          }
        }
      }
    }

    OnStopObserving("session") {
      Self.detach()
    }

    OnDestroy {
      Self.detach()
    }
  }
}

extension SynqCarPlayModule {
  fileprivate static func detach() {
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        CarPlayPlayer.shared.javaScriptAttached = false
        CarPlayPlayer.shared.emit = nil
      }
    }
  }
}

/// Carries the module to the main queue; it is only used there.
private struct ModuleBox: @unchecked Sendable {
  let value: SynqCarPlayModule
  init(_ value: SynqCarPlayModule) { self.value = value }
}
