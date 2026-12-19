Pod::Spec.new do |s|
  s.name           = 'SynqAppleMusic'
  s.version        = '1.0.0'
  s.summary        = 'Apple Music in SYNQ through MusicKit: the library, the catalog, and playback.'
  s.author         = 'SYNQ'
  s.homepage       = 'https://directedbyshawn.com/synq'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # The shared playback engine (packages/audio), which plays Apple Music
  # songs through this module's stream player.
  s.dependency 'SynqAudio'

  s.source_files = '**/*.swift'
  s.frameworks = 'MusicKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }
end
