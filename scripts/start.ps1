# Starts the demo and MCP server in the background on port 3102 (logs in server\server.log).
$server = Join-Path (Split-Path -Parent $PSScriptRoot) 'server'
$port = if ($env:PORT) { $env:PORT } else { '3102' }
$busy = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if ($busy) { Write-Host "Port $port already in use (PID $($busy.OwningProcess)). Open http://localhost:$port/"; exit 0 }
$env:PORT = $port
Start-Process -FilePath node -ArgumentList 'src/server.mjs' -WorkingDirectory $server -WindowStyle Hidden -RedirectStandardOutput (Join-Path $server 'server.log') -RedirectStandardError (Join-Path $server 'server.err.log')
Start-Sleep -Seconds 4
Get-Content (Join-Path $server 'server.log')
