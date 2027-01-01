@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.14 or newer, then run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\@electric-sql\pglite\package.json" (
  call npm ci
  if errorlevel 1 goto fail
)
call npm run setup
if errorlevel 1 goto fail
call npm run dev
if errorlevel 1 goto fail
exit /b 0
:fail
echo Stillday did not start. See the message above.
pause
exit /b 1
