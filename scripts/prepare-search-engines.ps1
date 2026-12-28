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

function Assert-Sha256([string]$Path, [string]$Expected, [string]$Name) {
  $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $Expected.ToLowerInvariant()) { throw "$Name checksum mismatch. Expected $Expected, got $actual." }
}
function Download-Verified([string]$Url, [string]$Destination, [string]$Sha256) {
  Invoke-WebRequest -Uri $Url -OutFile $Destination
  Assert-Sha256 -Path $Destination -Expected $Sha256 -Name $Url
}

# The non-V8 x64 PDFium build is sufficient for extraction and page rasterization.
$pdfiumArchive = Join-Path $tempRoot "pdfium-win-x64.tgz"
$pdfiumExtract = Join-Path $tempRoot "pdfium"
Download-Verified "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-win-x64.tgz" $pdfiumArchive "836a77c9053f624839c66010cddea7b675628a36b8831d2330178bb169d241b6"
Remove-Item -LiteralPath $pdfiumExtract -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $pdfiumExtract | Out-Null
& tar.exe -xzf $pdfiumArchive -C $pdfiumExtract
if ($LASTEXITCODE -ne 0) { throw "Could not extract the pinned PDFium archive." }
$pdfiumBinary = Get-ChildItem -LiteralPath $pdfiumExtract -Filter "pdfium.dll" -File -Recurse | Select-Object -First 1
if (-not $pdfiumBinary) { throw "The PDFium archive did not contain pdfium.dll." }
Copy-Item -LiteralPath $pdfiumBinary.FullName -Destination (Join-Path $pdfiumRoot "pdfium.dll") -Force

# Retain any notices present in the binary release, plus the upstream engine license and attestation.
$noticeRoot = Join-Path $pdfiumRoot "THIRD_PARTY_NOTICES"
New-Item -ItemType Directory -Force -Path $noticeRoot | Out-Null
Get-ChildItem -LiteralPath $pdfiumExtract -Directory -Recurse |
  Where-Object { $_.Name -eq "licenses" } |
  ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $noticeRoot "licenses") -Recurse -Force
  }
Get-ChildItem -LiteralPath $pdfiumExtract -File -Recurse |
  Where-Object { $_.Name -match '^(LICENSE|COPYING|PATENTS|NOTICE|THIRD_PARTY.*)
Invoke-WebRequest -Uri "https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8179/LICENSE?format=TEXT" -OutFile (Join-Path $tempRoot "pdfium-license.b64")
$encodedPdfiumLicense = [IO.File]::ReadAllText((Join-Path $tempRoot "pdfium-license.b64"))
[IO.File]::WriteAllBytes((Join-Path $noticeRoot "PDFium-LICENSE"), [Convert]::FromBase64String($encodedPdfiumLicense))
Invoke-WebRequest -Uri "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-attestation.json" -OutFile (Join-Path $noticeRoot "pdfium-attestation.json")

# Install pinned Tesseract, then copy its runtime files so the app does not rely on PATH.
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

# Compact integerized LSTM models are a good memory/speed compromise for the
# single OCR worker. Pin the source repository revision instead of tracking main.
$modelCommit = "87416418657359cb625c412a48b6e1d6d41c29bd"
foreach ($language in @("ara", "eng")) {
  $url = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/$language.traineddata"
  Invoke-WebRequest -Uri $url -OutFile (Join-Path $tessdataRoot "$language.traineddata")
}
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/LICENSE" -OutFile (Join-Path $noticeRoot "tessdata_fast-LICENSE")
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tesseract/5.5.6/LICENSE" -OutFile (Join-Path $noticeRoot "tesseract-LICENSE")
if (-not (Test-Path (Join-Path $tessdataRoot "ara.traineddata"))) { throw "Arabic Tesseract language data was not staged." }
& (Join-Path $tesseractRoot "tesseract.exe") "--tessdata-dir" $tessdataRoot "--list-langs"
if ($LASTEXITCODE -ne 0) { throw "The staged Tesseract runtime did not pass its language-data check." }
[IO.File]::WriteAllText($versionMarker, $expectedVersion + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Host "Staged PDFium 8230 and Tesseract 5.5.6 with Arabic/English models and license notices."
 } |
  ForEach-Object {
    $safeName = ($_.FullName.Substring($pdfiumExtract.Length)).TrimStart('\','/')
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $noticeRoot ($safeName -replace '[\\/]', '_')) -Force
  }
Invoke-WebRequest -Uri "https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8179/LICENSE?format=TEXT" -OutFile (Join-Path $tempRoot "pdfium-license.b64")
Invoke-WebRequest -Uri "https://pdfium.googlesource.com/pdfium/+/refs/heads/chromium/8179/PATENTS?format=TEXT" -OutFile (Join-Path $tempRoot "pdfium-patents.b64")
$encodedPdfiumLicense = [IO.File]::ReadAllText((Join-Path $tempRoot "pdfium-license.b64"))
[IO.File]::WriteAllBytes((Join-Path $noticeRoot "PDFium-LICENSE"), [Convert]::FromBase64String($encodedPdfiumLicense))
$encodedPdfiumPatents = [IO.File]::ReadAllText((Join-Path $tempRoot "pdfium-patents.b64"))
[IO.File]::WriteAllBytes((Join-Path $noticeRoot "PDFium-PATENTS"), [Convert]::FromBase64String($encodedPdfiumPatents))
Invoke-WebRequest -Uri "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8179/pdfium-attestation.json" -OutFile (Join-Path $noticeRoot "pdfium-attestation.json")

# Install pinned Tesseract, then copy its runtime files so the app does not rely on PATH.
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

# Compact integerized LSTM models are a good memory/speed compromise for the
# single OCR worker. Pin the source repository revision instead of tracking main.
$modelCommit = "87416418657359cb625c412a48b6e1d6d41c29bd"
foreach ($language in @("ara", "eng")) {
  $url = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/$language.traineddata"
  Invoke-WebRequest -Uri $url -OutFile (Join-Path $tessdataRoot "$language.traineddata")
}
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$modelCommit/LICENSE" -OutFile (Join-Path $noticeRoot "tessdata_fast-LICENSE")
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tesseract/5.5.6/LICENSE" -OutFile (Join-Path $noticeRoot "tesseract-LICENSE")
if (-not (Test-Path (Join-Path $tessdataRoot "ara.traineddata"))) { throw "Arabic Tesseract language data was not staged." }
& (Join-Path $tesseractRoot "tesseract.exe") "--tessdata-dir" $tessdataRoot "--list-langs"
if ($LASTEXITCODE -ne 0) { throw "The staged Tesseract runtime did not pass its language-data check." }
[IO.File]::WriteAllText($versionMarker, $expectedVersion + [Environment]::NewLine, [Text.Encoding]::ASCII)
Write-Host "Staged PDFium 8230 and Tesseract 5.5.6 with Arabic/English models and license notices."
