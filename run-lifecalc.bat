@echo off
setlocal

title LifeCalc
cd /d "%~dp0"

powershell -NoProfile -Command "try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:3000/' -TimeoutSec 2; if ($response.Content -like '*<title>LifeCalc*') { exit 0 } else { exit 1 } } catch { exit 2 }" >nul 2>nul
set "port_status=%errorlevel%"

if "%port_status%"=="0" (
  echo.
  echo LifeCalc is already running. Opening it now...
  start "" "http://localhost:3000"
  exit /b 0
)

if "%port_status%"=="1" (
  echo.
  echo Port 3000 is being used by another application.
  echo Close that application, then run this launcher again.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js and npm are required to run LifeCalc.
  echo Install Node.js from https://nodejs.org/ and try again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing LifeCalc dependencies...
  call npm install
  if errorlevel 1 (
    echo.
    echo Installation failed. Review the message above and try again.
    echo.
    pause
    exit /b 1
  )
)

echo.
echo Starting LifeCalc at http://localhost:3000
echo Keep this window open while using the app.
echo Press Ctrl+C here when you want to stop it.
echo.

call npm run dev -- --open

if errorlevel 1 (
  echo.
  echo LifeCalc stopped with an error.
  pause
)

endlocal
