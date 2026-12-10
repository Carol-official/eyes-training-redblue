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

rem --- Last resort: fetch a portable copy automatically ----------------------
rem Nothing found, so this is a fresh machine. Download the official portable
rem build once, into this folder. Nothing is written to C:.
rem Note: labels below are deliberately kept outside any ( ) block, because
rem jumping to a label inside a block corrupts cmd's block parsing.
if defined NODE_DIR goto :node_ready

echo [INFO] Node.js was not found on this computer.
echo        Downloading a portable copy ^(about 35 MB, one time only^)...
echo        It stays inside this folder and can be deleted at any time.
echo.
where curl >nul 2>&1
if errorlevel 1 goto :no_node

set "NV=22.23.4"
set "ZIP=%~dp0.tmp-node.zip"
set "EXT=%~dp0.tmp-node-ext"
set "FILE=node-v!NV!-win-x64.zip"
rem A Chinese mirror first: nodejs.org is very slow from here.
curl -L --fail --ssl-no-revoke --connect-timeout 20 --max-time 300 -o "!ZIP!" "https://registry.npmmirror.com/-/binary/node/v!NV!/!FILE!"
if not errorlevel 1 goto :got_zip
echo        Mirror failed, trying the official site ^(slower^)...
curl -L --fail --ssl-no-revoke --connect-timeout 20 --max-time 900 -o "!ZIP!" "https://nodejs.org/dist/v!NV!/!FILE!"
if errorlevel 1 goto :download_failed

:got_zip
if exist "!EXT!" rmdir /s /q "!EXT!"
mkdir "!EXT!" 2>nul
tar -xf "!ZIP!" -C "!EXT!" >nul 2>&1
if not exist "!EXT!\node-v!NV!-win-x64\node.exe" goto :download_failed
if not exist ".node" mkdir ".node"
xcopy "!EXT!\node-v!NV!-win-x64\*" ".node\" /E /I /H /Y >nul
rmdir /s /q "!EXT!" 2>nul
del "!ZIP!" >nul 2>&1
if not exist ".node\node.exe" goto :download_failed
set "NODE_DIR=%~dp0.node"
set "NODE_SRC=portable copy downloaded just now"

:node_ready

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
exit /b 0

:download_failed
echo.
echo [ERROR] The download failed.
echo.
echo         The machine cannot reach nodejs.org right now. Two options:
echo           1. Use a proxy, then run this file again:
echo                set HTTPS_PROXY=http://127.0.0.1:7897
echo                "启动.bat"
echo           2. Download node-v22.23.4-win-x64.zip from nodejs.org yourself,
echo              unpack it, and rename the inner folder to .node in this
echo              directory ^(so that .node\node.exe exists^).
echo.
pause
exit /b 1

:no_node
echo.
echo [ERROR] Node.js was not found on this computer.
echo.
echo         This app needs Node.js 20 or newer, and the automatic download
echo         could not run ^(curl.exe is missing^).
echo         Install the LTS version from https://nodejs.org/ , then run this
echo         file again.
echo.
pause
exit /b 1
