@preconcurrency import SDWebImage
import UIKit

/// Loads `synq-cover:///Album%20Covers/x.jpg?v=3` for expo-image: the preview
/// inside the cover at that path in `Documents/` (`CoverPreview`), else the
/// cover itself scaled down. Rows show it, where they used to read 2.5.2's
/// `cover_small.jpg`; it costs about the same.
final class CoverPreviewLoader: NSObject, SDImageLoader, @unchecked Sendable {
  static let scheme = "synq-cover"
  /// The preview's size, and what a cover without one is scaled to.
  static let maxPixel = 200

  private let queue = DispatchQueue(
    label: "synq.cover-preview", qos: .userInitiated, attributes: .concurrent)
  private let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

  func canRequestImage(for url: URL?) -> Bool {
    url?.scheme == Self.scheme
  }

  func requestImage(
    with url: URL?,
    options: SDWebImageOptions = [],
    context: [SDWebImageContextOption: Any]?,
    progress progressBlock: SDImageLoaderProgressBlock?,
    completed completedBlock: SDImageLoaderCompletedBlock? = nil
  ) -> SDWebImageOperation? {
    guard let url else {
      completedBlock?(nil, nil, Self.error("No cover URL."), true)
      return nil
    }
    let file = documents.appendingPathComponent(String(url.path.drop { $0 == "/" }))
    let done = completedBlock
    queue.async {
      let image = CoverPreview.image(at: file, maxPixel: Self.maxPixel).map {
        UIImage(cgImage: $0, scale: 1, orientation: .up)
      }
      DispatchQueue.main.async {
        if let image {
          done?(image, nil, nil, true)
        } else {
          done?(nil, nil, Self.error("The cover couldn't be read."), true)
        }
      }
    }
    return nil
  }

  func shouldBlockFailedURL(with url: URL, error: Error) -> Bool {
    // A cover written later gets a new version, so a new URL.
    false
  }

  private static func error(_ description: String) -> NSError {
    NSError(
      domain: "SynqMedia.CoverPreviewLoader", code: 1,
      userInfo: [NSLocalizedDescriptionKey: description])
  }
}
