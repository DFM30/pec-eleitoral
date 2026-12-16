$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$env:Path = "$HOME\.cargo\bin;$env:Path"
function Check { if ($LASTEXITCODE -ne 0) { throw "Falha: $LASTEXITCODE" } }
Get-Command cargo -ErrorAction Stop | Out-Null
Get-Command npm.cmd -ErrorAction Stop | Out-Null
npm.cmd install
Check
npm.cmd test
Check
npm.cmd audit
if ($LASTEXITCODE -ne 0) { Write-Warning 'Revise a auditoria antes de publicar.' }
npm.cmd run windows:build
Check
$Saida = Join-Path $HOME 'Downloads\PEC-Eleitoral-Desktop'
New-Item -ItemType Directory -Force -Path $Saida | Out-Null
$Bundles = @(Get-ChildItem 'src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis' -Filter '*.exe' -File)
if (!$Bundles.Count) { throw 'Instalador nao encontrado.' }
$Bundles | Copy-Item -Destination $Saida -Force
Get-ChildItem $Saida
