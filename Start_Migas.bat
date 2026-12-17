@echo off
setlocal EnableExtensions
cd /d "%~dp0" || exit /b 1

REM Startup only checks the local environment. Installation is a separate action.
set "PY=%~dp0.venv\Scripts\python.exe"

echo ============================================
echo   Migas Portable - local environment
echo   Folder: %cd%
echo ============================================

if not exist "%PY%" goto setup_needed
"%PY%" -B -c "import flask, flask_cors" >nul 2>nul
if errorlevel 1 goto setup_needed

if not defined MIGAS_PORT set "MIGAS_PORT=5055"
set "MIGAS_API_TOKEN="
set "MIGAS_MAX_UPLOAD_MB=500"
set "MIGAS_PYTHON=%PY%"
echo Starting local server at http://127.0.0.1:%MIGAS_PORT%/ ...
echo Keep this window open while using Migas.
"%PY%" -u launcher.py
set "ERR=%ERRORLEVEL%"
if not "%ERR%"=="0" (
  echo.
  echo App exited with an error ^(%ERR%^).
  pause
)
exit /b %ERR%

:setup_needed
echo ERROR: The local Migas environment is missing or cannot start.
echo Run Install_Or_Update.bat once while online, then open Start_Migas.bat.
pause
exit /b 1
