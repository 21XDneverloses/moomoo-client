@echo off
cd /d "%~dp0app"
if not exist "MooMoo Client.exe" (
  echo Extract the whole zip first, then run this again.
  pause
  exit /b
)
set "MMC_USER_DATA=%~dp0data"
set ELECTRON_RUN_AS_NODE=1
start "" /wait "MooMoo Client.exe" prep.js
set ELECTRON_RUN_AS_NODE=
start "" "MooMoo Client.exe"
