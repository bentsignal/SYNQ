import ExpoModulesCore

/// The solid background a sheet over the player fills in on its way to full
/// height. JavaScript: `src/components/sheet-background.tsx`.
public class SynqSheetBackgroundModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SynqSheetBackground")

    View(SheetBackgroundView.self) {
      Prop("color") { (view: SheetBackgroundView, color: UIColor) in
        view.color = color
      }
      Prop("lowestDetent") { (view: SheetBackgroundView, detent: Double) in
        view.lowestDetent = CGFloat(detent)
      }
    }
  }
}
