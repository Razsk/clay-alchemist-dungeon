$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

$outDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'trailer\audio'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$allVoices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices

function Get-VoiceByName($preferredName) {
  $v = $allVoices | Where-Object { $_.DisplayName -eq $preferredName } | Select-Object -First 1
  if (-not $v) {
    $v = $allVoices | Where-Object { $_.Gender -eq 'Male' -and $_.Language -like 'en-*' } | Select-Object -First 1
  }
  return $v
}

# Punchy 30-second trailer script across 3 distinct male OneCore voices
$lines = @(
  @{ file = 'vo_1_hook.wav';         voice = 'Microsoft George'; rate = '1.14'; pitch = '-2%';  text = 'Every clay brick is hand-sculpted. And every brick... is destructible.' },
  @{ file = 'vo_2_alchemist.wav';    voice = 'Microsoft Mark';   rate = '1.16'; pitch = '-3%';  text = 'Stand back, science incoming!' },
  @{ file = 'vo_3_combat.wav';       voice = 'Microsoft George'; rate = '1.18'; pitch = '0%';   text = 'Bank flasks off walls, ignite gas clouds, and mind the friendly fire!' },
  @{ file = 'vo_4_thief.wav';        voice = 'Microsoft James';  rate = '1.26'; pitch = '+12%'; text = 'Shiny shiny! Mine now!' },
  @{ file = 'vo_5_traps_chests.wav'; voice = 'Microsoft George'; rate = '1.18'; pitch = '0%';   text = 'Outwit four ruthless traps, stop the Goblin Thief, and crack open chests of gold.' },
  @{ file = 'vo_6_crafting.wav';     voice = 'Microsoft George'; rate = '1.20'; pitch = '0%';   text = 'Procedural dungeons, four 3D reagents, and recipes to counter every hazard.' },
  @{ file = 'vo_7_climax.wav';       voice = 'Microsoft George'; rate = '1.16'; pitch = '-3%';  text = 'Breach secret vaults, shatter the keystones, and blow up the whole room!' },
  @{ file = 'vo_8_outro.wav';        voice = 'Microsoft George'; rate = '1.06'; pitch = '-4%';  text = 'Clay Alchemist Dungeon. Sculpt. Brew. Detonate.' }
)

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer

foreach ($item in $lines) {
  $v = Get-VoiceByName $item.voice
  $synth.Voice = $v
  $escaped = [System.Security.SecurityElement]::Escape($item.text)
  $ssml = @"
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="$($v.Language)">
  <prosody rate="$($item.rate)" pitch="$($item.pitch)">$escaped</prosody>
</speak>
"@
  $stream = Await-WinRT ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $outPath = Join-Path $outDir $item.file
  $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
  $fs = [System.IO.File]::Create($outPath)
  try {
    $netStream.CopyTo($fs)
  } finally {
    $fs.Dispose()
    $netStream.Dispose()
    $stream.Dispose()
  }
  $size = (Get-Item $outPath).Length
  Write-Output "OK $($item.file) [$($v.DisplayName)] bytes=$size"
}

$synth.Dispose()
Write-Output "ALL_VO_DONE"
