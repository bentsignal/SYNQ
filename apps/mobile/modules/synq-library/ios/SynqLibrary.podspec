Pod::Spec.new do |s|
  s.name           = 'SynqLibrary'
  s.version        = '1.0.0'
  s.summary        = 'The library database for native code: reads, likes, and playlists, written as @synq/db writes them.'
  s.author         = 'SYNQ'
  s.homepage       = 'https://directedbyshawn.com/synq'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # SQLite3's header only: the symbols resolve to expo-sqlite's copy, already
  # linked into the app, so one SQLite in the process takes the file locks.
  s.dependency 'ExpoSQLite'

  # Store/ also builds as a Swift package for `swift test` on macOS (Package.swift).
  s.source_files = 'Store/**/*.swift', 'Module/**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
