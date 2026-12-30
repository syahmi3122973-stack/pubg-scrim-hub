@echo off
title ScrimHub PhotoCraft Bridge
cd /d "c:\Users\rykho\pubg-hub"

REM Start PhotoCraft Live MCP if port 7878 is not listening yet
powershell -NoProfile -Command "if (-not (Test-NetConnection 127.0.0.1 -Port 7878 -InformationLevel Quiet -WarningAction SilentlyContinue)) { Start-Process 'C:\Users\rykho\OneDrive\Desktop\PhotoCraft Live MCP.lnk' }"

REM Start ScrimHub Craft Bridge if port 4179 is not listening yet
powershell -NoProfile -Command "if (Test-NetConnection 127.0.0.1 -Port 4179 -InformationLevel Quiet -WarningAction SilentlyContinue) { Write-Host 'ScrimHub Craft Bridge sudah aktif di http://127.0.0.1:4179'; exit 0 } else { exit 1 }"
if %errorlevel%==0 exit /b 0

echo Memulakan ScrimHub PhotoCraft Bridge (http://127.0.0.1:4179)...
node scripts/photocraft-bridge.mjs
pause
