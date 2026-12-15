# Builds the release APK. Run it from your own terminal, NOT from inside the
# Claude app: the Claude app is a packaged Windows app, so packages it
# downloads land in its private copy of AppData and are invisible here.
#
#   & .\tool\build_release.ps1
#   & .\tool\build_release.ps1 -Install   # also install on the POCO phone

param([switch]$Install)
$ErrorActionPreference = 'Stop'

# The machine PATH is broken (see docs/HANDOVER.md); rebuild it.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' +
            [Environment]::GetEnvironmentVariable('Path', 'Machine')

Set-Location (Join-Path $PSScriptRoot '..')

# Gradle daemons started from another environment may see a different cache.
Push-Location android
& .\gradlew.bat --stop | Out-Null
Pop-Location

flutter pub get
if ($LASTEXITCODE -ne 0) { throw 'flutter pub get failed' }
flutter build apk --release
if ($LASTEXITCODE -ne 0) { throw 'release build failed' }

$apk = 'build\app\outputs\flutter-apk\app-release.apk'
Write-Host "Built $apk"
if ($Install) {
  adb -s jbdqwonv9hx4jbxk install -r $apk
}
