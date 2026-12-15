@echo off
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
if not exist "dist\index.html" (
  call npm.cmd run build
)
if not exist "dist-electron\main\index.js" (
  call npm.cmd run build
)
start "" "node_modules\electron\dist\electron.exe" .
