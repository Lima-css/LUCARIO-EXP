param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
  [ValidateSet('Chrome','Edge','Both')][string]$Browser = 'Both'
)
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'host.ps1'
if (-not (Test-Path $source)) { throw 'Falta windows-ocr/host.ps1.' }
$installDir = Join-Path $env:LOCALAPPDATA 'Lucario\WindowsOcr'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
$hostScript = Join-Path $installDir 'host.ps1'
Copy-Item $source $hostScript -Force
$manifestPath = Join-Path $installDir 'com.lucario.ocr.json'
$hostManifest = @{
  name = 'com.lucario.ocr'
  description = 'OCR local de Windows para Lucario EXP'
  path = (Join-Path $PSHOME 'powershell.exe')
  type = 'stdio'
  allowed_origins = @("chrome-extension://$ExtensionId/")
  args = @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',$hostScript)
} | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($manifestPath, $hostManifest, [System.Text.UTF8Encoding]::new($false))
$registrations = @()
if ($Browser -in @('Chrome','Both')) { $registrations += 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.lucario.ocr' }
if ($Browser -in @('Edge','Both')) { $registrations += 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lucario.ocr' }
foreach ($key in $registrations) {
  New-Item -Path $key -Force | Out-Null
  Set-Item -Path $key -Value $manifestPath
}
Write-Host 'Puente de OCR de Windows instalado.' -ForegroundColor Green
Write-Host "ID de Lucario autorizado: $ExtensionId"
Write-Host "Archivo del host: $manifestPath"
Write-Host 'Reinicia Chrome/Edge o vuelve a cargar la extensión para probar Escanear.'
