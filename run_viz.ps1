# Crime Algorithm Visualizer — PowerShell launcher
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "Crime Algorithm Visualizer" -ForegroundColor Red
Write-Host ""

# Free port 8000 if an old server is still running
$portLine = netstat -ano | Select-String "127.0.0.1:8000.*LISTENING"
if ($portLine) {
    $pid = ($portLine -split '\s+')[-1]
    Write-Host "Port 8000 in use (PID $pid) — stopping old server..." -ForegroundColor Yellow
    Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

Write-Host "[1/3] Installing Python dependencies..."
pip install -r api\requirements.txt -q

Write-Host "[2/3] Building frontend..."
Push-Location frontend
npm install --silent 2>$null
npm run build
Pop-Location

Write-Host "[3/3] Starting server at http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop.`n"
python -m uvicorn api.server:app --host 127.0.0.1 --port 8000
