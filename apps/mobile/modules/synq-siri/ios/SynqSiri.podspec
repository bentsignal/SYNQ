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
  # The library database, shared with CarPlay (modules/synq-library).
  s.dependency 'SynqLibrary'

  s.source_files = '**/*.swift'
  # `swift test` on macOS (Package.swift).
  s.exclude_files = 'Tests/**/*'
  s.frameworks = 'Intents'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
