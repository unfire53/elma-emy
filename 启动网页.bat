@echo off
setlocal
cd /d "%~dp0prototype"

set "NODE_EXE="
for /f "delims=" %%I in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%I"
if not defined NODE_EXE if exist "C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe" set "NODE_EXE=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe"

if not defined NODE_EXE (
  echo Node.js was not found. Install Node.js or open this project in Codex.
  pause
  exit /b 1
)
if not exist "node_modules\astro\bin\astro.mjs" (
  echo Project dependencies are missing from the prototype folder.
  pause
  exit /b 1
)

echo Starting the website. Keep this window open.
start "" /b cmd /c "timeout /t 5 /nobreak >nul & start "" "http://127.0.0.1:4321/site/""
"%NODE_EXE%" node_modules\astro\bin\astro.mjs dev --host 127.0.0.1 --port 4321 --force
echo Website server stopped.
pause
