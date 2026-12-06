Pod::Spec.new do |s|
  s.name           = 'SynqSiri'
  s.version        = '1.0.0'
  s.summary        = 'Plays the library from Siri, without JavaScript.'
  s.author         = 'SYNQ'
  s.homepage       = 'https://directedbyshawn.com/synq'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # The playback engine, shared with JavaScript.
  s.dependency 'SynqAudio'
  # SQLite3's header only: the symbols resolve to expo-sqlite's copy, already
  # linked into the app, so one SQLite in the process takes the file locks.
  s.dependency 'ExpoSQLite'

  s.source_files = '**/*.swift'
  s.frameworks = 'Intents'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
