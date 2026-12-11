$ErrorActionPreference = 'Stop'
foreach ($key in @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.lucario.ocr',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lucario.ocr'
)) { Remove-Item -Path $key -Recurse -Force -ErrorAction SilentlyContinue }
Remove-Item -Path (Join-Path $env:LOCALAPPDATA 'Lucario\WindowsOcr') -Recurse -Force -ErrorAction SilentlyContinue
Write-Host 'Puente local de Lucario eliminado.' -ForegroundColor Green
