$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$nativeRoot = Join-Path $repositoryRoot "src-tauri/resources/native"
$pdfiumRoot = Join-Path $nativeRoot "pdfium"
$tesseractRoot = Join-Path $nativeRoot "tesseract"
$tessdataRoot = Join-Path $tesseractRoot "tessdata"
$tempBase = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }
$tempRoot = Join-Path $tempBase "shihab-search-engines"
$versionMarker = Join-Path $nativeRoot "search-engines.version"
$expectedVersion = "pdfium-chromium-8179|tesseract-5.5.6|tessdata_fast-87416418657359cb625c412a48b6e1d6d41c29bd"

$ready = (Test-Path (Join-Path $pdfiumRoot "pdfium.dll")) -and
  (Test-Path (Join-Path $tesseractRoot "tesseract.exe")) -and
  (Test-Path (Join-Path $tessdataRoot "ara.traineddata")) -and
  (Test-Path (Join-Path $tessdataRoot "eng.traineddata")) -and
  (Test-Path $versionMarker) -and
  ((Get-Content -Raw $versionMarker).Trim() -eq $expectedVersion)
if ($ready) {
  Write-Host "Pinned PDFium and Tesseract runtimes are already staged."
  exit 0
}

New-Item -ItemType Directory -Force -Path $pdfiumRoot, $tesseractRoot, $tessdataRoot, $tempRoot | Out-Null
Remove-Item -LiteralPath $pdfiumRoot -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $tesseractRoot -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $pdfiumRoot, $tesseractRoot, $tessdataRoot | Out-Null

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

# PDFium's non-V8 build supplies the C API required for text extraction and rasterization.
$pdfiumArchive = Join-Path $tempRoot "pdfium-win-x64.tgz"
$pdfiumExtract = Join-Path $tempRoot "pdfium-extract"
Download-Verified "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-win-x64.tgz" $pdfiumArchive "836a77c9053f624839c66010cddea7b675628a36b8831d2330178bb169d241b6"
Remove-Item -LiteralPath $pdfiumExtract -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $pdfiumExtract | Out-Null
& tar.exe -xzf $pdfiumArchive -C $pdfiumExtract
if ($LASTEXITCODE -ne 0) { throw "Could not extract the pinned PDFium archive." }

$pdfiumBinary = Get-ChildItem -LiteralPath $pdfiumExtract -Filter "pdfium.dll" -File -Recurse | Select-Object -First 1
if (-not $pdfiumBinary) { throw "The PDFium archive did not contain pdfium.dll." }
Copy-Item -LiteralPath $pdfiumBinary.FullName -Destination (Join-Path $pdfiumRoot "pdfium.dll") -Force

# Retain the upstream PDFium licence, third-party notices and binary attestation.
$noticeRoot = Join-Path $pdfiumRoot "THIRD_PARTY_NOTICES"
New-Item -ItemType Directory -Force -Path $noticeRoot | Out-Null
$pdfiumLicense = Get-ChildItem -LiteralPath $pdfiumExtract -Filter "LICENSE" -File -Recurse | Select-Object -First 1
if (-not $pdfiumLicense) { throw "The PDFium archive did not contain its upstream LICENSE file." }
Copy-Item -LiteralPath $pdfiumLicense.FullName -Destination (Join-Path $noticeRoot "PDFium-LICENSE") -Force

$pdfiumLicensesDirectory = Get-ChildItem -LiteralPath $pdfiumExtract -Directory -Recurse | Where-Object { $_.Name -eq "licenses" } | Select-Object -First 1
if (-not $pdfiumLicensesDirectory) { throw "The PDFium archive did not contain its third-party licenses directory." }
Copy-Item -LiteralPath $pdfiumLicensesDirectory.FullName -Destination (Join-Path $noticeRoot "licenses") -Recurse -Force

$pdfiumPatentsBase64 = Join-Path $tempRoot "pdfium-patents.b64"
Invoke-WebRequest -Uri "https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8179/PATENTS?format=TEXT" -OutFile $pdfiumPatentsBase64
$encodedPdfiumPatents = (Get-Content -Raw $pdfiumPatentsBase64).Trim()
[IO.File]::WriteAllBytes((Join-Path $noticeRoot "PDFium-PATENTS"), [Convert]::FromBase64String($encodedPdfiumPatents))
Invoke-WebRequest -Uri "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-attestation.json" -OutFile (Join-Path $noticeRoot "pdfium-attestation.json")

# Tesseract's official 5.5.6 Windows installer is NSIS. /D= is last and unquoted.
$tesseractInstaller = Join-Path $tempRoot "tesseract-5.5.6-setup.exe"
$tesseractSpdx = Join-Path $noticeRoot "tesseract-5.5.6.spdx.json"
Download-Verified "https://github.com/tesseract-ocr/tesseract/releases/download/5.5.6/tesseract-ocr-w64-setup-5.5.6.20261219.exe" $tesseractInstaller "094084a2c183be3b2d834ae5e15a942ebb85695ea164b1364e50d650c931d7e8"
Download-Verified "https://github.com/tesseract-ocr/tesseract/releases/download/5.5.6/tesseract-ocr-w64-setup-5.5.6.20261219.spdx.json" $tesseractSpdx "a6c07334b7b1c1ace36bf34e449d35eb6425d49f344f92d506df080050ed9bc7"

$installRoot = Join-Path $tempRoot "tesseract-install"
Remove-Item -LiteralPath $installRoot -Recurse -Force -ErrorAction SilentlyContinue
$process = Start-Process -FilePath $tesseractInstaller -ArgumentList @("/S", "/D=$installRoot") -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Tesseract installer failed with exit code $($process.ExitCode)." }
$tesseractExe = Get-ChildItem -LiteralPath $installRoot -Filter "tesseract.exe" -File -Recurse | Select-Object -First 1
if (-not $tesseractExe) { throw "Tesseract installation did not contain tesseract.exe." }
Copy-Item -LiteralPath $tesseractExe.FullName -Destination (Join-Path $tesseractRoot "tesseract.exe") -Force
Get-ChildItem -LiteralPath $installRoot -Filter "*.dll" -File -Recurse | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $tesseractRoot $_.Name) -Force
}

# Compact integerized LSTM models reduce disk size and resident memory.
$modelCommit = "87416418657359cb625c412a48b6e1d6d41c29bd"
foreach ($language in @("ara", "eng")) {
  $modelUrl = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/$language.traineddata"
  Invoke-WebRequest -Uri $modelUrl -OutFile (Join-Path $tessdataRoot "$language.traineddata")
}
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/LICENSE" -OutFile (Join-Path $noticeRoot "tessdata_fast-LICENSE")
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tesseract/5.5.6/LICENSE" -OutFile (Join-Path $noticeRoot "tesseract-LICENSE")

if (-not (Test-Path (Join-Path $tessdataRoot "ara.traineddata"))) { throw "Arabic Tesseract language data was not staged." }
if (-not (Test-Path (Join-Path $tessdataRoot "eng.traineddata"))) { throw "English Tesseract language data was not staged." }
& (Join-Path $tesseractRoot "tesseract.exe") "--tessdata-dir" $tessdataRoot "--list-langs"
if ($LASTEXITCODE -ne 0) { throw "The staged Tesseract runtime did not pass its language-data check." }

[IO.File]::WriteAllText($versionMarker, $expectedVersion + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Host "Staged PDFium 160.0.8179.0 and Tesseract 5.5.6 with Arabic/English models and license notices."
