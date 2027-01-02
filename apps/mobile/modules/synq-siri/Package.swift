// swift-tools-version: 6.0
// What a request means and plays (SpokenRequest, SpokenHints, MediaSelection, PlayerSession) builds as a plain Swift
// package so it can be tested on macOS with `swift test`. The CocoaPod
// (ios/SynqSiri.podspec) compiles the same sources with the rest, which needs
// iOS (SiriKit's media search, the playback engine).
import PackageDescription

let package = Package(
  name: "SynqSiri",
  platforms: [.iOS("16.4"), .macOS(.v13)],
  dependencies: [
    .package(path: "../synq-library"),
  ],
  targets: [
    .target(
      name: "SynqSiriRequests",
      dependencies: [.product(name: "SynqLibraryStore", package: "synq-library")],
      path: "ios",
      sources: ["MediaSelection.swift", "PlayerSession.swift", "SpokenHints.swift", "SpokenRequest.swift"],
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
    .testTarget(
      name: "SynqSiriRequestsTests",
      dependencies: ["SynqSiriRequests"],
      path: "ios/Tests/SynqSiriRequestsTests",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
  ]
)
