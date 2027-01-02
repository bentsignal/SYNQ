import Foundation

/// Development builds only: how Siri worded each request, in
/// `Library/Caches/siri-requests.log`. Siri's fields rarely match what was
/// said, and the phone's own log hides them, so this is how to see what a
/// phrase became (the README says how to copy it off a phone).
enum SiriRequestLog {
  static func add(_ line: @autoclosure () -> String) {
    #if DEBUG
      let url = URL.cachesDirectory.appending(path: "siri-requests.log")
      let entry = Data("\(Date().formatted(.iso8601)) \(line())\n".utf8)
      if let file = try? FileHandle(forWritingTo: url) {
        defer { try? file.close() }
        _ = try? file.seekToEnd()
        try? file.write(contentsOf: entry)
      } else {
        try? entry.write(to: url)
      }
    #endif
  }
}
