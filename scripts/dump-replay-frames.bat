@echo off
REM Extract 2 fps JPEG frames from a local MP4 recording for fast headless Rust replay testing.
REM Usage: scripts\dump-replay-frames.bat "C:\path\to\test_match_day5.mp4" [output_folder]
REM Then POST {"folderPath":"<output_folder>","matchId":"replay_headless"} to http://127.0.0.1:3030/api/engine/replay

if "%~1"=="" (
  echo Usage: dump-replay-frames.bat ^<input.mp4^> [output_dir]
  exit /b 1
)

set "INPUT=%~1"
set "OUT=%~2"
if "%OUT%"=="" set "OUT=%~dpn1_frames_2fps"

mkdir "%OUT%" 2>nul
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo [ERROR] ffmpeg not found in PATH. Install via: winget install Gyan.FFmpeg
  exit /b 1
)

echo Extracting 2 fps JPEGs from "%INPUT%" into "%OUT%" ...
ffmpeg -hide_banner -loglevel warning -i "%INPUT%" -vf fps=2 -q:v 3 "%OUT%\frame_%%05d.jpg"
echo Done. Feed folder into POST http://127.0.0.1:3030/api/engine/replay
