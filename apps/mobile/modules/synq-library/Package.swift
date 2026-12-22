// swift-tools-version: 6.0
// The library store (ios/Store) builds as a plain Swift package so its writes
// can be tested on macOS with `swift test`, against a database made by the
// app's own migrations (packages/db/drizzle). The CocoaPod
// (ios/SynqLibrary.podspec) compiles the same sources with the Expo module.
import PackageDescription

let package = Package(
  name: "SynqLibrary",
  platforms: [.iOS("16.4"), .macOS(.v13)],
  products: [
    .library(name: "SynqLibraryStore", targets: ["SynqLibraryStore"]),
  ],
  targets: [
    .target(name: "SynqLibraryStore", path: "ios/Store"),
    .testTarget(
      name: "SynqLibraryStoreTests",
      dependencies: ["SynqLibraryStore"],
      path: "ios/Tests/SynqLibraryStoreTests",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
  ]
)
