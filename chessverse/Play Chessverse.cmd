@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 with npm, then run this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules\express\package.json" (
  echo Installing Chessverse dependencies for this first launch...
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "client\dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
set NODE_ENV=production
node scripts/launch.mjs
if errorlevel 1 goto failed
exit /b 0

:failed
echo Could not start Chessverse. See README.md for manual setup.
pause
exit /b 1
