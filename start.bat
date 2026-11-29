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

rem Catalogue = dump officiel pornhub.com-db.csv (pipe-delimited)
if "%PH_DB_PATH%"=="" (
  set "PH_DB_PATH=%USERPROFILE%\Desktop\fichier pornhub\pornhub.com-db.csv"
)
if not exist "%PH_DB_PATH%" (
  echo [BurnHubs] Fichier introuvable:
  echo   %PH_DB_PATH%
  pause
  exit /b 1
)

rem 0 = tout importer (~5M lignes, long). Ex: set PH_DB_LIMIT=200000
if "%PH_DB_LIMIT%"=="" set "PH_DB_LIMIT=0"
set "PH_DB_RESET=1"
set "HOST=127.0.0.1"
set "PORT=3015"
set "SKIP_DEMO=1"

echo [BurnHubs] Liberation du port %PORT% si occupe...
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":%PORT%"') do (
  taskkill /F /PID %%P >nul 2>&1
)

echo [BurnHubs] Import: %PH_DB_PATH%
echo [BurnHubs] Limite: %PH_DB_LIMIT%  (0 = catalogue complet)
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
