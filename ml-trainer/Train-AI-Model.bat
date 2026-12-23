@echo off
title ScrimHub AI Digit Model Trainer
cd /d "%~dp0"
echo ====================================================
echo   ScrimHub PUBG Mobile Micro-CNN 1-Click Trainer
echo ====================================================
echo.
if not exist "raw_dataset" (
  echo [1/3] Generating bootstrap seed crops...
  python bootstrap_seed.py --out ./raw_dataset --per-class 36
) else (
  echo [1/3] Using existing raw_dataset (keeping real scrim crops)...
  python bootstrap_seed.py --out ./raw_dataset --per-class 24
)
if errorlevel 1 (
  echo [ERROR] Seed generation failed. Check Python installation.
  pause
  exit /b 1
)

echo.
echo [2/3] Installing/checking Python ML requirements...
python -m pip install --quiet -r requirements.txt
if errorlevel 1 (
  echo [ERROR] pip install failed.
  pause
  exit /b 1
)

echo.
echo [3/3] Training Micro-CNN and exporting ONNX (opset=13)...
set OUT_FILE=output\pubg_digits_v1.onnx
if exist "%OUT_FILE%" (
  set OUT_FILE=output\pubg_digits_v2.onnx
)
python train_model.py --data ./raw_dataset --out "%OUT_FILE%" --epochs 20 --per-class 450
if errorlevel 1 (
  echo [ERROR] Training failed.
  pause
  exit /b 1
)

echo.
echo [DONE] Model saved to: %cd%\%OUT_FILE%
echo Open ScrimHub Desktop -> AI Vision ^& Model Manager -> Import ^& Hot-Reload!
pause
