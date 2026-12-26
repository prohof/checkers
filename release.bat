@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node tools\release.js %*
set ERR=%ERRORLEVEL%
if not "%ERR%"=="0" goto failed
echo.
pause
exit /b 0
:failed
echo.
echo Release failed. See the message above.
pause
exit /b 1
:nonode
echo Node.js not found. Install it from https://nodejs.org/ and run this file again.
pause
exit /b 1
