# Builds the Windows release: portable ZIP + one-click Setup.exe (IExpress).
param(
  [string]$Version = '1.0.0',
  [string]$Root = (Resolve-Path "$PSScriptRoot\..").Path
)

$ErrorActionPreference = 'Stop'
$hostDir = Join-Path $Root 'host'
$releaseDir = Join-Path $hostDir 'release'
$payload = Join-Path $releaseDir 'payload'
$exe = Join-Path $releaseDir 'PCAnywhere.exe'
$helper = Join-Path $hostDir 'helper\PCAnywhere.Helper.exe'

if (-not (Test-Path $exe)) { throw "Build the host exe first (npm run build:exe in host). Missing $exe" }
if (-not (Test-Path $helper)) { throw "Compile the helper first. Missing $helper" }

if (Test-Path $payload) { Remove-Item $payload -Recurse -Force }
New-Item -ItemType Directory -Force -Path $payload | Out-Null

Copy-Item $exe (Join-Path $payload 'PCAnywhere.exe') -Force
Copy-Item $helper (Join-Path $payload 'PCAnywhere.Helper.exe') -Force
Copy-Item (Join-Path $hostDir 'installer\install.ps1') $payload -Force
Copy-Item (Join-Path $hostDir 'installer\uninstall.ps1') $payload -Force
Copy-Item (Join-Path $hostDir 'installer\README.txt') $payload -Force

# Portable zip
$portable = Join-Path $releaseDir "PC-Anywhere-$Version-windows-x64.zip"
if (Test-Path $portable) { Remove-Item $portable -Force }
Compress-Archive -Path (Join-Path $payload '*') -DestinationPath $portable -CompressionLevel Optimal
Write-Host "portable: $portable"

# One-click installer with IExpress (ships with Windows)
$sedPath = Join-Path $releaseDir 'setup.sed'
$target = Join-Path $releaseDir "PC-Anywhere-$Version-Setup.exe"
if (Test-Path $target) { Remove-Item $target -Force }

$files = @('PCAnywhere.exe', 'PCAnywhere.Helper.exe', 'install.ps1', 'uninstall.ps1', 'README.txt')
$sed = @()
$sed += '[Version]'
$sed += 'Class=IEXPRESS'
$sed += 'SEDVersion=3'
$sed += '[Options]'
$sed += 'PackagePurpose=InstallApp'
$sed += 'ShowInstallProgramWindow=1'
$sed += 'HideExtractAnimation=1'
$sed += 'UseLongFileName=1'
$sed += 'InsideCompressed=1'
$sed += 'CAB_FixedSize=0'
$sed += 'CAB_ResvCodeSigning=0'
$sed += 'RebootMode=N'
$sed += 'InstallPrompt=PC ANYWHERE will install the host, add a firewall rule for ports 8788-8789 and start at login.'
$sed += 'DisplayLicense='
$sed += 'FinishMessage=PC ANYWHERE is installed. The PC panel opens in your browser.'
$sed += "TargetName=$target"
$sed += 'FriendlyName=PC ANYWHERE Setup'
$sed += 'AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -File install.ps1'
$sed += 'PostInstallCmd=<None>'
$sed += 'AdminQuietInstCmd='
$sed += 'UserQuietInstCmd='
$sed += 'SourceFiles=SourceFiles'
$sed += '[Strings]'
for ($i = 0; $i -lt $files.Count; $i++) {
  $sed += "FILE$i=$($files[$i])"
}
$sed += '[SourceFiles]'
$sed += "SourceFiles0=$payload\"
$sed += '[SourceFiles0]'
for ($i = 0; $i -lt $files.Count; $i++) {
  $sed += "%FILE$i%="
}
Set-Content -Path $sedPath -Value $sed -Encoding ASCII

Write-Host "running IExpress…"
$proc = Start-Process -FilePath "$env:SystemRoot\System32\iexpress.exe" -ArgumentList "/N /Q $sedPath" -Wait -PassThru
if (-not (Test-Path $target)) { throw "IExpress did not produce $target" }
Write-Host "installer: $target"
Get-Item $target, $portable | Select-Object Name, Length | Format-Table -AutoSize
