@echo off
setlocal
cd /d "%~dp0app"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js and pnpm first.
  pause
  exit /b 1
)
if not exist "node_modules\astro\bin\astro.mjs" (
  echo Dependencies are missing. Run: pnpm --dir app install --frozen-lockfile
  pause
  exit /b 1
)
set "PAGES_BASE="
echo Official website - app/src - http://127.0.0.1:4321/
start "" /b cmd /c "timeout /t 4 /nobreak >nul & start "" "http://127.0.0.1:4321/""
node scripts\run-astro.mjs dev --host 127.0.0.1 --port 4321
echo Server stopped.
pause
