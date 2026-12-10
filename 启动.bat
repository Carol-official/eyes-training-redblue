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

rem ==========================================================================
rem Locate Node.js. Priority order:
rem   1. node.exe already reachable through PATH (a normal system install)
rem   2. a portable copy shipped inside this project: .node\node.exe
rem   3. the managed runtime used during the original setup (version-agnostic)
rem ==========================================================================
set "NODE_DIR="
set "NODE_SRC="

for %%I in (node.exe) do if not defined NODE_DIR if exist "%%~$PATH:I" (
  set "NODE_DIR=%%~dpI"
  set "NODE_SRC=system PATH"
)

if not defined NODE_DIR if exist "%~dp0.node\node.exe" (
  set "NODE_DIR=%~dp0.node"
  set "NODE_SRC=portable copy inside this folder"
)

if not defined NODE_DIR if exist "H:\WorkBuddyCache\binaries\node\versions" (
  for /f "delims=" %%D in ('dir /b /ad /o-n "H:\WorkBuddyCache\binaries\node\versions" 2^>nul') do (
    if not defined NODE_DIR if exist "H:\WorkBuddyCache\binaries\node\versions\%%D\node.exe" (
      set "NODE_DIR=H:\WorkBuddyCache\binaries\node\versions\%%D"
      set "NODE_SRC=managed runtime (WorkBuddy)"
    )
  )
)

if not defined NODE_DIR (
  echo [ERROR] Node.js was not found on this computer.
  echo.
  echo         This app needs Node.js 20 or newer.
  echo         Install the LTS version from https://nodejs.org/ , then run
  echo         this file again.
  echo.
  pause
  exit /b 1
)

set "PATH=%NODE_DIR%;%PATH%"
for /f "delims=" %%V in ('node -v 2^>nul') do set "NODE_VER=%%V"
echo [INFO] Node.js !NODE_VER!  -- found via !NODE_SRC!
if /i "!NODE_SRC!"=="managed runtime (WorkBuddy)" (
  echo        Note: this Node comes from the WorkBuddy installation. If a
  echo        WorkBuddy update ever removes it, install Node.js yourself from
  echo        nodejs.org and this script will pick it up automatically.
)
echo.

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
    echo         Check the network connection, then run this file again.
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
