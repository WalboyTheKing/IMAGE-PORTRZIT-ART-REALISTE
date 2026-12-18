@echo off
setlocal
title AI Image Studio - Demarrage local (0 FCFA)

echo ==================================================
echo   AI Image Studio - Lancement sur Windows 11
echo ==================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js 20+ n'est pas installe ou absent du PATH.
  echo Telechargez Node.js LTS sur https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installation des dependances npm...
  call npm install
  if errorlevel 1 (
    echo [ERREUR] Echec de npm install.
    pause
    exit /b 1
  )
)

if not exist ".env" (
  echo Creation de .env depuis .env.example...
  copy ".env.example" ".env" >nul
)

echo.
echo Verification rapide de ComfyUI local sur http://127.0.0.1:8188 ...
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:8188/system_stats' -TimeoutSec 2 | Out-Null; Write-Host '[OK] ComfyUI detecte.' } catch { Write-Host '[INFO] ComfyUI non demarre. Lancez run_nvidia_gpu.bat ou run_cpu.bat dans votre dossier ComfyUI.' }"

echo.
echo Demarrage de AI Image Studio sur http://localhost:3000 ...
call npm run dev
endlocal
