# Dev mode — API + Vite hot reload
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$portLine = netstat -ano | Select-String "127.0.0.1:8000.*LISTENING"
if ($portLine) {
    $pid = ($portLine -split '\s+')[-1]
    Write-Host "Port 8000 in use (PID $pid) — stopping old server..." -ForegroundColor Yellow
    Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

Write-Host "Starting dev mode"
Write-Host "  API:      http://127.0.0.1:8000"
Write-Host "  Frontend: http://127.0.0.1:5173`n"

pip install -r api\requirements.txt -q

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot'; python -m uvicorn api.server:app --reload --port 8000"
Start-Sleep -Seconds 2

Push-Location frontend
npm install --silent 2>$null
npm run dev
Pop-Location
