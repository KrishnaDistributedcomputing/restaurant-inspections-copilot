# Re-downloads the latest DineSafe CSV. Restart the server afterwards (stop.ps1, start.ps1).
Set-Location (Join-Path (Split-Path -Parent $PSScriptRoot) 'server')
node scripts/fetch-data.mjs
