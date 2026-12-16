# Stops the server listening on port 3102 (or $env:PORT).
$port = if ($env:PORT) { $env:PORT } else { '3102' }
Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force; Write-Host "Stopped PID $($_.OwningProcess)" }
