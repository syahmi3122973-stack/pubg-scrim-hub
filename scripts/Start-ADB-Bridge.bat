@echo off
title ScrimHub ADB Auto-Scroll Bridge (127.0.0.1:4178)
cd /d "%~dp0\.."
echo Memulakan ScrimHub ADB Auto-Scroll Bridge pada http://127.0.0.1:4178 ...
echo Jangan tutup tetingkap ini semasa menggunakan Auto-Scroll 1 Emulator.
echo.
node scripts\adb-bridge.mjs
pause
