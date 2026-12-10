@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Eyes Training - Launcher

echo ==================================================
echo   Binocular Vision Explorer - Local Launcher
echo   Address: http://127.0.0.1:5173
echo ==================================================
echo.

rem --- Node.js check -------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH.
  echo Install Node.js 20 or newer from https://nodejs.org/ and run again.
  echo.
  pause
  exit /b 1
)

rem --- Already running? Then just open the browser -------------------------
netstat -ano | findstr ":5173" | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo [INFO] Port 5173 is already in use - a server instance is running.
  echo        Opening the existing instance instead of starting a new one.
  echo.
  echo        If the page looks OUTDATED after you changed files, that old
  echo        instance is still holding the port. Close this window, end all
  echo        node.exe processes in Task Manager, then run this file again.
  start "" "http://127.0.0.1:5173"
  timeout /t 3 >nul
  exit /b 0
)

rem --- First run: install dependencies ------------------------------------
if not exist "node_modules" (
  echo [1/2] node_modules not found. Installing dependencies...
  echo        This happens once only and may take a few minutes.
  echo.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [ERROR] Dependency installation failed.
    echo         Check the network, then run this file again.
    echo.
    pause
    exit /b 1
  )
  echo.
) else (
  echo [1/2] Dependencies OK.
)

rem --- Start the dev server ----------------------------------------------
echo [2/2] Starting server...
echo.
echo   Keep this window open while using the app.
echo   Press Ctrl+C to stop the server.
echo.
call npm start
echo.
echo Server stopped.
pause
