@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [BurnHubs] Installe Node.js LTS: https://nodejs.org
  echo Puis relance start.bat
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [BurnHubs] npm install...
  call npm install
  if errorlevel 1 (
    echo Echec npm install. Sur Windows, installe "Desktop development with C++" si better-sqlite3 echoue.
    pause
    exit /b 1
  )
)

rem Dossier videos par defaut = Bureau\fichier pornhub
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
