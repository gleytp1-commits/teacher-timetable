$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$dest='release\win-unpacked'
if(Test-Path "$dest\resources\app.asar"){
  Rename-Item -LiteralPath $dest -NewName ('previous-win-unpacked-'+(Get-Date -Format yyyyMMddHHmmss))
}
New-Item -ItemType Directory -Force "$dest\solver" | Out-Null
Copy-Item -LiteralPath 'src-tauri\target\release\teacher-timetable.exe' -Destination "$dest\Teacher Timetable.exe" -Force
Copy-Item -LiteralPath 'src-tauri\target\release\solver\timetable-solver.exe' -Destination "$dest\solver" -Force

if(Test-Path 'src-tauri/target/release/WebView2Loader.dll'){
  Copy-Item -LiteralPath 'src-tauri/target/release/WebView2Loader.dll' -Destination $dest -Force
}
