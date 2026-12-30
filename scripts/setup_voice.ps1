$ErrorActionPreference = 'Stop'

$root = Join-Path $env:LOCALAPPDATA 'ARIS'
$venv = Join-Path $root 'venv'
$models = Join-Path $root 'models'
$modelName = 'vosk-model-small-en-us-0.15'
$modelPath = Join-Path $models $modelName
$python = Get-Command python -ErrorAction SilentlyContinue

if (-not $python) {
    throw 'Python 3.11 or later is required. Install Python, then run this script again.'
}

New-Item -ItemType Directory -Force -Path $root, $models | Out-Null
if (-not (Test-Path (Join-Path $venv 'Scripts\python.exe'))) {
    & $python.Source -m venv $venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the ARIS voice environment.' }
}
$venvPython = Join-Path $venv 'Scripts\python.exe'
& $venvPython -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot '..\voice\requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install the local voice dependencies.' }

if (-not (Test-Path (Join-Path $modelPath 'am'))) {
    $stage = New-Item -ItemType Directory -Path (Join-Path $models ([guid]::NewGuid().ToString()))
    $archive = Join-Path $stage.FullName 'model.zip'
    try {
        Invoke-WebRequest -UseBasicParsing -Uri ('https://alphacephei.com/vosk/models/' + $modelName + '.zip') -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive).Hash -ne '30F26242C4EB449F948E42CB302DD7A686CB29A3423A8367F99FF41780942498') {
            throw 'The Vosk archive failed SHA-256 verification.'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $stage.FullName
        if (Test-Path -LiteralPath $modelPath) { throw "Move the incomplete model aside and retry: $modelPath" }
        Move-Item -LiteralPath (Join-Path $stage.FullName $modelName) -Destination $modelPath
    } finally {
        Remove-Item -LiteralPath $stage.FullName -Recurse -Force
    }
}

# An am directory can survive a partial extraction. Verify the actual model
# and both decoders, even when setup found an existing installation.
& $venvPython -B (Join-Path $PSScriptRoot '..\voice\worker.py') $modelPath --check-model
if ($LASTEXITCODE -ne 0) {
    throw "Speech model validation failed. Check Python dependencies and move any incomplete model aside before retrying: $modelPath"
}
Write-Host 'ARIS offline speech recognition is ready.'
Write-Host ('Python: ' + $venvPython)
Write-Host ('Model: ' + $modelPath)
