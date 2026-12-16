# One-time setup and start on Windows: download data, run tests, start the server on port 3102.
$ErrorActionPreference = 'Stop'
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'server'
Set-Location $server
if (-not (Test-Path 'data\dinesafe.csv')) { node scripts/fetch-data.mjs }
npm test
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
if (-not $env:PORT) { $env:PORT = '3102' }
node src/server.mjs
