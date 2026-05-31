@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js was not found.
  echo Please install Node.js LTS first: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo Starting Serial Assistant at http://127.0.0.1:5173/
echo Use Chrome or Edge for Web Serial support.
echo.
node tools\static-server.cjs
pause
