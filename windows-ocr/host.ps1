# Lucario Native Messaging host. Requires Windows PowerShell 5.1 and Windows.Media.Ocr.
# Native host protocol: 4-byte little-endian length, followed by UTF-8 JSON.
$ErrorActionPreference = 'Stop'
$inputStream = [Console]::OpenStandardInput()
$outputStream = [Console]::OpenStandardOutput()
$reader = [System.IO.BinaryReader]::new($inputStream)
$writer = [System.IO.BinaryWriter]::new($outputStream)

function Read-Exact([System.IO.BinaryReader]$source, [int]$count) {
  $bytes = $source.ReadBytes($count)
  if ($bytes.Length -ne $count) { throw 'Mensaje incompleto del navegador.' }
  return ,$bytes
}

function Await-WinRt([object]$operation, [type]$resultType) {
  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object {
      $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
  if (-not $method) { throw 'No se encontró el adaptador WinRT AsTask.' }
  $task = $method.MakeGenericMethod($resultType).Invoke($null, @($operation))
  $task.GetAwaiter().GetResult()
}

function Invoke-WindowsOcr([byte[]]$imageBytes) {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapRotation, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $ocrType = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime]
  $decoderType = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $bitmapType = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $streamType = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if (-not $engine) { throw 'Windows OCR no está disponible. Instala un paquete de idioma de Windows.' }

  $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
  $dataWriter = [Windows.Storage.Streams.DataWriter]::new($stream)
  $dataWriter.WriteBytes($imageBytes)
  [void](Await-WinRt $dataWriter.StoreAsync() ([uint32]))
  $dataWriter.DetachStream() | Out-Null
  $stream.Seek(0)
  $decoder = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) $decoderType
  $allText = [System.Collections.Generic.List[string]]::new()
  try {
    foreach ($rotation in @(
      [Windows.Graphics.Imaging.BitmapRotation]::None,
      [Windows.Graphics.Imaging.BitmapRotation]::Clockwise90,
      [Windows.Graphics.Imaging.BitmapRotation]::Clockwise180,
      [Windows.Graphics.Imaging.BitmapRotation]::Clockwise270
    )) {
      $transform = [Windows.Graphics.Imaging.BitmapTransform]::new()
      $transform.Rotation = $rotation
      $bitmap = Await-WinRt ($decoder.GetSoftwareBitmapAsync(
        [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
        [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,
        $transform,
        [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,
        [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage
      )) $bitmapType
      try {
        $result = Await-WinRt ($engine.RecognizeAsync($bitmap)) $ocrType
        if (-not [string]::IsNullOrWhiteSpace([string]$result.Text)) { $allText.Add([string]$result.Text) }
      } finally { $bitmap.Dispose() }
    }
    return ($allText -join "`n")
  } finally {
    $stream.Dispose()
  }
}

function Send-Response([object]$value) {
  $json = ConvertTo-Json -InputObject $value -Compress -Depth 4
  $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($json)
  $writer.Write([int]$bytes.Length)
  $writer.Write($bytes)
  $writer.Flush()
}

try {
  while ($true) {
    $prefix = $reader.ReadBytes(4)
    if ($prefix.Length -eq 0) { break }
    if ($prefix.Length -ne 4) { throw 'Prefijo de mensaje incompleto.' }
    $length = [BitConverter]::ToInt32($prefix, 0)
    if ($length -lt 2 -or $length -gt 22000000) { throw 'Tamaño de mensaje no permitido.' }
    $messageBytes = Read-Exact $reader $length
    $request = [System.Text.Encoding]::UTF8.GetString($messageBytes) | ConvertFrom-Json
    if ($request.action -ne 'recognize' -or [string]$request.base64 -notmatch '^[A-Za-z0-9+/]+={0,2}$') {
      Send-Response @{ ok = $false; error = 'Solicitud inválida.' }
      continue
    }
    $imageBytes = [Convert]::FromBase64String([string]$request.base64)
    if ($imageBytes.Length -eq 0 -or $imageBytes.Length -gt 12000000) {
      Send-Response @{ ok = $false; error = 'La imagen supera el límite.' }
      continue
    }
    try {
      $text = Invoke-WindowsOcr $imageBytes
      Send-Response @{ ok = $true; text = $text }
    } catch {
      [Console]::Error.WriteLine($_.Exception.Message)
      Send-Response @{ ok = $false; error = 'Windows OCR no pudo procesar la imagen.' }
    } finally {
      [Array]::Clear($imageBytes, 0, $imageBytes.Length)
    }
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
