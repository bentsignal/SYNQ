import UIKit

/// One menu item as JavaScript sends it (`menuJson` in `src/components/menu.ts`):
/// an action with an `id`, or a submenu with `children`.
struct MenuItemData: Decodable {
  let id: String
  let title: String
  let image: String?
  let destructive: Bool?
  let children: [MenuItemData]?
}

enum Menu {
  /// The groups as inline sections, so iOS draws separators between them.
  /// `select` runs with the chosen action's `id`.
  static func elements(json: String, select: @escaping (String) -> Void) -> [UIMenuElement] {
    guard let data = json.data(using: .utf8),
      let groups = try? JSONDecoder().decode([[MenuItemData]].self, from: data)
    else { return [] }
    return groups.map { group in
      UIMenu(options: .displayInline, children: group.map { element($0, select: select) })
    }
  }

  /// The same items as accessibility actions, in menu order: a submenu's items
  /// are named with it ("Go to Artists: Mara").
  static func accessibilityActions(json: String, select: @escaping (String) -> Void)
    -> [UIAccessibilityCustomAction]
  {
    guard let data = json.data(using: .utf8),
      let groups = try? JSONDecoder().decode([[MenuItemData]].self, from: data)
    else { return [] }
    func action(_ name: String, _ item: MenuItemData) -> UIAccessibilityCustomAction {
      let id = item.id
      return UIAccessibilityCustomAction(
        name: name, image: item.image.flatMap { UIImage(systemName: $0) }
      ) { _ in
        select(id)
        return true
      }
    }
    return groups.flatMap { group in
      group.flatMap { item in
        guard let children = item.children else { return [action(item.title, item)] }
        return children.map { action("\(item.title): \($0.title)", $0) }
      }
    }
  }

  private static func element(_ item: MenuItemData, select: @escaping (String) -> Void)
    -> UIMenuElement
  {
    let image = item.image.flatMap { UIImage(systemName: $0) }
    if let children = item.children {
      return UIMenu(
        title: item.title, image: image, children: children.map { element($0, select: select) })
    }
    let id = item.id
    return UIAction(
      title: item.title, image: image,
      attributes: item.destructive == true ? .destructive : []
    ) { _ in select(id) }
  }
}
