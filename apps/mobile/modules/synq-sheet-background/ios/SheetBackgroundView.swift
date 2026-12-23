import ExpoModulesCore
import UIKit

/// A sheet's solid background, which fills in as the sheet rises from its
/// lowest detent to full height: clear (so the sheet is glass) at the lowest,
/// opaque at the top.
///
/// A sheet with no background of its own is glass at a partial detent, but at
/// full height iOS swaps the glass for a material tinted by what's behind it,
/// which over the player's colors comes out green. A background that switched
/// on at the detent would pop in, so this follows the sheet frame by frame,
/// through drags and the snap animations alike, and costs no JavaScript.
///
/// It goes anywhere in the sheet's React Native content and takes no space. The
/// background itself goes into UIKit's container, behind the sheet's screen,
/// since React Native owns the screen's own subviews.
final class SheetBackgroundView: ExpoView {
  /// Below this much travel past the lowest detent the background stays clear:
  /// a floating sheet rests a little above its detent's height.
  private static let restingSlack: CGFloat = 0.04

  var color: UIColor = .clear {
    didSet { fill.backgroundColor = color }
  }
  /// The sheet's lowest detent, as a fraction of full height. At 1 the
  /// background is always opaque.
  var lowestDetent: CGFloat = 1

  private let fill = UIView()
  private var link: CADisplayLink?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    fill.isUserInteractionEnabled = false
    fill.isAccessibilityElement = false
    fill.alpha = 0
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    link?.invalidate()
    link = nil
    guard window != nil, let screen = presentedScreen(), let holder = screen.superview else {
      fill.removeFromSuperview()
      return
    }
    if fill.superview !== holder {
      holder.insertSubview(fill, belowSubview: screen)
    }
    update()
    let next = CADisplayLink(target: self, selector: #selector(update))
    next.add(to: .main, forMode: .common)
    link = next
  }

  /// The view of the presented view controller this view is in.
  private func presentedScreen() -> UIView? {
    var responder: UIResponder? = self
    while let current = responder, !(current is UIViewController) { responder = current.next }
    var controller = responder as? UIViewController
    while let parent = controller?.parent { controller = parent }
    guard let controller, controller.presentingViewController != nil else { return nil }
    return controller.view
  }

  @objc private func update() {
    guard let window, let screen = presentedScreen(), fill.superview === screen.superview else {
      return
    }
    if fill.frame != screen.frame { fill.frame = screen.frame }
    // Where the sheet is on screen now, mid-animation too.
    let layer = screen.layer.presentation() ?? screen.layer
    let top = layer.convert(CGPoint.zero, to: window.layer.presentation() ?? window.layer).y
    let full = window.bounds.height - window.safeAreaInsets.top
    guard full > 0 else { return }
    let shown = (window.bounds.height - top) / full
    let start = lowestDetent + Self.restingSlack
    let progress = start >= 1 ? 1 : (shown - start) / (1 - start)
    let alpha = min(max(progress, 0), 1)
    if fill.alpha != alpha { fill.alpha = alpha }
  }
}
