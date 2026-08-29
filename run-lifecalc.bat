@echo off
setlocal

title LifeCalc
cd /d "%~dp0"
set "launch_host=127.0.0.1"

set "launch_port=3000"
:find_available_port
netstat -ano | findstr /R /C:":%launch_port% .*LISTENING" >nul 2>nul
if errorlevel 1 goto port_ready
set /a launch_port+=1
if %launch_port% LEQ 3010 goto find_available_port
echo.
echo LifeCalc could not find an available local port between 3000 and 3010.
echo Close an unused local server, then run this launcher again.
echo.
pause
exit /b 1

:port_ready
if not "%launch_port%"=="3000" (
  echo.
  echo Port 3000 is already in use.
  echo Starting the current project on port %launch_port%...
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
echo Starting LifeCalc at http://%launch_host%:%launch_port%
echo Keep this window open while using the app.
echo Press Ctrl+C here when you want to stop it.
echo.

call npm run dev -- --host %launch_host% --port %launch_port% --open

if errorlevel 1 (
  echo.
  echo LifeCalc stopped with an error.
  pause
)

endlocal
