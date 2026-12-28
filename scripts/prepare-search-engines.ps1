$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$nativeRoot = Join-Path $repositoryRoot "src-tauri/resources/native"
$pdfiumRoot = Join-Path $nativeRoot "pdfium"
$tempBase = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }
$tempRoot = Join-Path $tempBase "shihab-pdfium"
$versionMarker = Join-Path $nativeRoot "pdfium.version"
$expectedVersion = "pdfium-chromium-8179"

$ready = (Test-Path (Join-Path $pdfiumRoot "pdfium.dll")) -and
  (Test-Path $versionMarker) -and
  ((Get-Content -Raw $versionMarker).Trim() -eq $expectedVersion)
if ($ready) {
  Write-Host "The pinned PDFium runtime is already staged."
  exit 0
}

New-Item -ItemType Directory -Force -Path $nativeRoot, $tempRoot | Out-Null
Remove-Item -LiteralPath $pdfiumRoot -Recurse -Force -ErrorAction SilentlyContinue
# Remove obsolete files from previous local builds.
Remove-Item -LiteralPath (Join-Path $nativeRoot "tesseract") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath (Join-Path $nativeRoot "search-engines.version") -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $pdfiumRoot | Out-Null

function Assert-Sha256([string]$Path, [string]$Expected, [string]$Name) {
  $algorithm = [System.Security.Cryptography.SHA256]::Create()
  $stream = [IO.File]::OpenRead($Path)
  try {
    $hashBytes = $algorithm.ComputeHash($stream)
    $actual = ([BitConverter]::ToString($hashBytes)).Replace("-", "").ToLowerInvariant()
  }
  finally {
    $stream.Dispose()
    $algorithm.Dispose()
  }
  if ($actual -ne $Expected.ToLowerInvariant()) {
    throw "$Name checksum mismatch. Expected $Expected, got $actual."
  }
}
function Download-Verified([string]$Url, [string]$Destination, [string]$Sha256) {
  Invoke-WebRequest -Uri $Url -OutFile $Destination
  Assert-Sha256 -Path $Destination -Expected $Sha256 -Name $Url
}

# PDFium's non-V8 Windows build supplies the native PDF parser used for viewing and embedded-text extraction.
$pdfiumArchive = Join-Path $tempRoot "pdfium-win-x64.tgz"
$pdfiumExtract = Join-Path $tempRoot "pdfium-extract"
Download-Verified "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-win-x64.tgz" $pdfiumArchive "836a77c9053f624839c66010cddea7b675628a36b8831d2330178bb169d241b"
Remove-Item -LiteralPath $pdfiumExtract -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $pdfiumExtract | Out-Null
& tar.exe -xzf $pdfiumArchive -C $pdfiumExtract
if ($LASTEXITCODE -ne 0) { throw "Could not extract the pinned PDFium archive." }

$pdfiumBinary = Get-ChildItem -LiteralPath $pdfiumExtract -Filter "pdfium.dll" -File -Recurse | Select-Object -First 1
if (-not $pdfiumBinary) { throw "The PDFium archive did not contain pdfium.dll." }
Copy-Item -LiteralPath $pdfiumBinary.FullName -Destination (Join-Path $pdfiumRoot "pdfium.dll") -Force

# Retain the upstream licence, third-party notices and binary attestation.
$noticeRoot = Join-Path $pdfiumRoot "THIRD_PARTY_NOTICES"
New-Item -ItemType Directory -Force -Path $noticeRoot | Out-Null
$pdfiumLicense = Get-ChildItem -LiteralPath $pdfiumExtract -Filter "LICENSE" -File -Recurse | Select-Object -First 1
if (-not $pdfiumLicense) { throw "The PDFium archive did not contain its upstream LICENSE file." }
Copy-Item -LiteralPath $pdfiumLicense.FullName -Destination (Join-Path $noticeRoot "PDFium-LICENSE") -Force

$pdfiumLicensesDirectory = Get-ChildItem -LiteralPath $pdfiumExtract -Directory -Recurse | Where-Object { $_.Name -eq "licenses" } | Select-Object -First 1
if (-not $pdfiumLicensesDirectory) { throw "The PDFium archive did not contain its third-party licences directory." }
Copy-Item -LiteralPath $pdfiumLicensesDirectory.FullName -Destination (Join-Path $noticeRoot "licenses") -Recurse -Force
Invoke-WebRequest -Uri "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-attestation.json" -OutFile (Join-Path $noticeRoot "pdfium-attestation.json")

[IO.File]::WriteAllText($versionMarker, $expectedVersion + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Host "Staged PDFium 160.0.8179.0 with its upstream licence, third-party notices and attestation."
