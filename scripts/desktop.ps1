param([ValidateSet('dev','build','dist','dist:dir','test')] [string]$Task='dev')
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if(Test-Path .toolchain/cargo/bin/rustup.exe) {
  $env:CARGO_HOME="$PWD\.toolchain\cargo"
  $env:RUSTUP_HOME="$PWD\.toolchain\rustup"
  $env:Path="$PWD\.toolchain\cargo\bin;$PWD\.toolchain\mingw64\bin;$env:Path"
  $env:CARGO_PROFILE_DEV_DEBUG='0'
  $env:CARGO_BUILD_JOBS='4'
}
if(!(Test-Path build/solver/timetable-solver.exe) -or
   (Get-Item solver/scheduler.py).LastWriteTime -gt (Get-Item build/solver/timetable-solver.exe).LastWriteTime) {
  npm.cmd run build:solver
  if($LASTEXITCODE){exit $LASTEXITCODE}
}
$cli='.\node_modules\.bin\tauri.cmd'
if($Task -eq 'dev'){
  & $cli dev
  exit $LASTEXITCODE
}
if($Task -eq 'test'){
  npm.cmd run build:next
  if($LASTEXITCODE){exit $LASTEXITCODE}
  cargo test --locked --manifest-path src-tauri/Cargo.toml
  if($LASTEXITCODE){exit $LASTEXITCODE}
  cargo build --locked --manifest-path src-tauri/Cargo.toml --features custom-protocol
  if($LASTEXITCODE){exit $LASTEXITCODE}
  $app=Start-Process -WindowStyle Hidden -FilePath "$PWD\src-tauri\target\debug\teacher-timetable.exe" -ArgumentList '--smoke-test-ui' -PassThru -Wait
  exit $app.ExitCode
}
if($Task -eq 'dist'){
  if($env:TAURI_SIGNING_PRIVATE_KEY){
    $trusted=(Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).plugins.updater.pubkey
    if($env:TIMETABLE_PUBLIC_KEY -and $trusted -cne $env:TIMETABLE_PUBLIC_KEY){throw 'Updater public key mismatch'}
    & $cli build --config src-tauri/tauri.signed.conf.json
  }else{
    & $cli build
  }
}else{
  & $cli build --no-bundle
}
if($LASTEXITCODE){exit $LASTEXITCODE}
& .\scripts\stage.ps1
