import ExpoModulesCore

/// Tells JavaScript when native code wrote to the library, so its queries
/// refresh (`src/features/library/native-changes.ts`).
public final class SynqLibraryModule: Module {
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SynqLibrary")

    Events("change")

    OnStartObserving("change") {
      guard self.observer == nil else { return }
      self.observer = NotificationCenter.default.addObserver(
        forName: LibraryChanges.notification, object: nil, queue: nil
      ) { [weak self] _ in
        self?.sendEvent("change", [:])
      }
    }

    OnStopObserving("change") {
      self.stopObserving()
    }

    OnDestroy {
      self.stopObserving()
    }
  }

  private func stopObserving() {
    if let observer {
      NotificationCenter.default.removeObserver(observer)
    }
    observer = nil
  }
}
