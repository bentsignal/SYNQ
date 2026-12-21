Pod::Spec.new do |s|
  s.name           = 'SynqCarPlay'
  s.version        = '1.0.0'
  s.summary        = 'SYNQ in CarPlay: the library, playback, and likes, without JavaScript.'
  s.author         = 'SYNQ'
  s.homepage       = 'https://directedbyshawn.com/synq'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # The shared playback engine (packages/audio, PlaybackHub).
  s.dependency 'SynqAudio'
  # expo-sqlite's SQLite, the copy JavaScript uses (LibraryReader.swift).
  s.dependency 'ExpoSQLite'

  s.source_files = '**/*.swift'
  s.frameworks = 'CarPlay', 'MediaPlayer'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
