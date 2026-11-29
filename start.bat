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
  echo Tu as lance start.bat tout seul ^(ex: dans Downloads^).
  echo Il faut le DOSSIER COMPLET du projet, avec:
  echo   package.json
  echo   server.js
  echo   public\
  echo   start.bat
  echo.
  echo 1. Telecharge le ZIP:
  echo    https://github.com/ultimate76300-alt/projetprn/archive/refs/heads/cursor/burnhubs-site-151f.zip
  echo 2. Clic droit ^> Extraire tout
  echo 3. Ouvre le dossier extrait
  echo 4. Double-clique start.bat DANS CE DOSSIER
  echo.
  pause
  exit /b 1
)

if not exist "%~dp0server.js" (
  echo [BurnHubs] server.js manquant dans %CD%
  echo Telecharge le projet complet puis relance.
  pause
  exit /b 1
)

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
    echo Echec npm install.
    echo Si better-sqlite3 echoue, installe "Desktop development with C++" ^(Visual Studio Build Tools^).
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
