import CoreGraphics
import Foundation
import ImageIO

/// A cover's 200 px preview, kept inside the cover JPEG as its EXIF
/// thumbnail: an APP1 segment right after the start-of-image marker, whose
/// TIFF data has an empty first directory and a second one (IFD1) pointing at
/// the preview's JPEG bytes. Image viewers show the full cover and ignore it;
/// ImageIO hands it back without decoding the cover
/// (`kCGImageSourceCreateThumbnailFromImageIfAbsent`). The cover's own bytes
/// are copied as they are, so adding a preview never re-encodes it.
enum CoverPreview {
  /// An APP1 segment holds at most 65,533 bytes, headers included.
  static let maxBytes = 65_000

  static func isJPEG(_ data: Data) -> Bool {
    data.count > 4 && data[data.startIndex] == 0xFF && data[data.startIndex + 1] == 0xD8
  }

  /// The cover with `preview` as its EXIF thumbnail, any EXIF it had before
  /// dropped (a camera's metadata, or an older preview).
  static func embedding(_ preview: Data, in cover: Data) -> Data {
    var out = Data([0xFF, 0xD8])
    out.append(segment(preview))
    out.append(withoutExif(cover))
    return out
  }

  private static func le16(_ value: Int) -> [UInt8] {
    [UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)]
  }

  private static func le32(_ value: Int) -> [UInt8] {
    [0, 8, 16, 24].map { UInt8((value >> $0) & 0xFF) }
  }

  private static func segment(_ preview: Data) -> Data {
    // TIFF header, little-endian, first directory at offset 8.
    var tiff: [UInt8] = [0x49, 0x49, 0x2A, 0x00] + le32(8)
    // IFD0: no entries; IFD1 follows at offset 14.
    tiff += le16(0) + le32(14)
    // IFD1: three entries and no next directory, then the preview.
    let previewOffset = 14 + 2 + 3 * 12 + 4
    tiff += le16(3)
    tiff += le16(0x0103) + le16(3) + le32(1) + le32(6)  // Compression: JPEG
    tiff += le16(0x0201) + le16(4) + le32(1) + le32(previewOffset)  // JPEGInterchangeFormat
    tiff += le16(0x0202) + le16(4) + le32(1) + le32(preview.count)  // JPEGInterchangeFormatLength
    tiff += le32(0)
    var payload = Data("Exif".utf8) + Data([0, 0]) + Data(tiff)
    payload.append(preview)
    let length = payload.count + 2
    var out = Data([0xFF, 0xE1, UInt8((length >> 8) & 0xFF), UInt8(length & 0xFF)])
    out.append(payload)
    return out
  }

  /// A JPEG after its start-of-image marker, without APP1 EXIF segments.
  /// Everything else (other metadata, the image) is kept byte for byte.
  private static func withoutExif(_ jpeg: Data) -> Data {
    let bytes = [UInt8](jpeg)
    var out = Data()
    var index = 2
    while index + 4 <= bytes.count, bytes[index] == 0xFF {
      let marker = bytes[index + 1]
      // Start of scan: the image data runs from here to the end.
      if marker == 0xDA { break }
      // Markers without a length (fill bytes, restart markers).
      if marker == 0xFF || marker == 0x01 || (0xD0...0xD7).contains(marker) {
        out.append(contentsOf: bytes[index..<(index + 2)])
        index += 2
        continue
      }
      let length = Int(bytes[index + 2]) << 8 | Int(bytes[index + 3])
      let end = index + 2 + length
      guard length >= 2, end <= bytes.count else { break }
      let isExif =
        marker == 0xE1 && length >= 8
        && bytes[(index + 4)..<(index + 10)].elementsEqual([0x45, 0x78, 0x69, 0x66, 0, 0])
      if !isExif { out.append(contentsOf: bytes[index..<end]) }
      index = end
    }
    out.append(contentsOf: bytes[index...])
    return out
  }

  /// The cover at `url` for a row: its preview when it has one, else the
  /// whole cover scaled to `maxPixel`. Reads only the file's header for a
  /// preview.
  static func image(at url: URL, maxPixel: Int) -> CGImage? {
    let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithURL(url as CFURL, sourceOptions) else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageIfAbsent: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: maxPixel,
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
  }
}
