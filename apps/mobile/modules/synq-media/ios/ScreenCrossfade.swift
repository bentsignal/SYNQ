import UIKit

/// Settings → Theme's crossfade between light and dark. A picture of the
/// screen is held over it while the scheme changes underneath, then fades
/// out, so the switch dissolves instead of flashing, and UIKit's bars, which
/// change at once, don't run ahead of React's views, which change a frame or
/// two later. JavaScript: `src/features/preferences/appearance-fade.ts`.
@MainActor
enum ScreenCrossfade {
  private static var cover: UIView?
  /// If JavaScript never lets go, the picture fades anyway.
  private static let failsafe: Duration = .seconds(1.5)

  /// Covers the screen with a picture of itself.
  static func hold() {
    cover?.removeFromSuperview()
    cover = nil
    guard let window = keyWindow(),
      let picture = window.snapshotView(afterScreenUpdates: false)
    else { return }
    picture.frame = window.bounds
    picture.isUserInteractionEnabled = false
    window.addSubview(picture)
    cover = picture
    Task { @MainActor [weak picture] in
      try? await Task.sleep(for: failsafe)
      if let picture, picture === cover { release(seconds: 0.2) }
    }
  }

  /// Fades the picture out over what's on screen now.
  static func release(seconds: Double) {
    guard let picture = cover else { return }
    cover = nil
    UIView.animate(
      withDuration: seconds, delay: 0, options: [.curveEaseInOut, .allowUserInteraction]
    ) {
      picture.alpha = 0
    } completion: { _ in
      picture.removeFromSuperview()
    }
  }

  private static func keyWindow() -> UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow)
  }
}
