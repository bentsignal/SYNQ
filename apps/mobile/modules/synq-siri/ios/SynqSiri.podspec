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
  # expo-sqlite's copy of SQLite: one SQLite in the process, so its file
  # locks agree with the library connection JavaScript holds.
  s.dependency 'ExpoSQLite'

  s.source_files = '**/*.swift'
  s.frameworks = 'Intents'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
