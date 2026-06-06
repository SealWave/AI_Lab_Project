@echo off
cd /d "%~dp0"
echo Crime Algorithm Visualizer
echo.
echo Tip: In PowerShell use:  .\run_viz.bat   or   .\run_viz.ps1
echo.

for /f "tokens=5" %%a in ('netstat -ano ^| findstr "127.0.0.1:8000.*LISTENING"') do (
    echo Port 8000 in use ^(PID %%a^) - stopping old server...
    taskkill /PID %%a /F >nul 2>&1
    timeout /t 1 /nobreak >nul
)

echo [1/3] Installing Python dependencies...
pip install -r api\requirements.txt -q
echo [2/3] Building frontend...
cd frontend
call npm install
call npm run build
cd ..
echo [3/3] Starting server at http://127.0.0.1:8000
echo Press Ctrl+C to stop.
python -m uvicorn api.server:app --host 127.0.0.1 --port 8000
