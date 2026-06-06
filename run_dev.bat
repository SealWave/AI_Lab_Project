@echo off
cd /d "%~dp0"
echo Starting dev mode (API + Vite frontend)
echo Tip: In PowerShell use:  .\run_dev.bat   or   .\run_dev.ps1
echo API:      http://127.0.0.1:8000
echo Frontend: http://127.0.0.1:5173
echo.

for /f "tokens=5" %%a in ('netstat -ano ^| findstr "127.0.0.1:8000.*LISTENING"') do (
    echo Port 8000 in use ^(PID %%a^) - stopping old server...
    taskkill /PID %%a /F >nul 2>&1
    timeout /t 1 /nobreak >nul
)

start "API" cmd /k "cd /d %~dp0 && pip install -r api\requirements.txt -q && python -m uvicorn api.server:app --reload --port 8000"
timeout /t 2 /nobreak >nul
cd frontend
call npm install
call npm run dev
