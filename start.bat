@echo off
setlocal
cd /d "%~dp0"

echo.
echo [BurnHubs] Dossier: %CD%
echo.

if not exist "%~dp0package.json" (
  echo ========================================
  echo  ERREUR: projet incomplet
  echo ========================================
  echo.
  echo Telecharge le ZIP complet:
  echo https://github.com/ultimate76300-alt/projetprn/archive/refs/heads/cursor/burnhubs-site-151f.zip
  echo Puis Extraire tout, et lance start.bat DANS le dossier extrait.
  echo.
  pause
  exit /b 1
)

if not exist "%~dp0server.js" (
  echo [BurnHubs] server.js manquant dans %CD%
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [BurnHubs] Installe Node.js 22+ LTS: https://nodejs.org
  pause
  exit /b 1
)

echo [BurnHubs] npm install...
call npm install
if errorlevel 1 (
  echo Echec npm install.
  pause
  exit /b 1
)

rem Videos = dossier parent si le projet est dans "fichier pornhub\projetprn-..."
if "%VIDEOS_DIR%"=="" (
  set "VIDEOS_DIR=%USERPROFILE%\Desktop\fichier pornhub"
)
if not exist "%VIDEOS_DIR%\" (
  echo [BurnHubs] Dossier introuvable: "%VIDEOS_DIR%"
  echo Utilisation du dossier local .\videos
  set "VIDEOS_DIR=%~dp0videos"
)

set "HOST=127.0.0.1"
set "PORT=3015"
set "SKIP_DEMO=1"

echo [BurnHubs] Videos: %VIDEOS_DIR%
echo [BurnHubs] Seed catalogue...
call npm run seed
if errorlevel 1 (
  echo Seed a echoue.
  pause
  exit /b 1
)

echo.
echo [BurnHubs] Ouverture http://127.0.0.1:3015/
start "" "http://127.0.0.1:3015/"
echo [BurnHubs] Ctrl+C pour arreter
echo.
node server.js
pause
