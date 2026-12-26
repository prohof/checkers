@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

title Shahki - server
echo Starting the Checkers server...
echo The browser will open automatically. Keep this window open while playing.
echo To stop the server press Ctrl+C.
echo.
node server.js --open %*
if errorlevel 1 goto failed
echo.
echo Server stopped.
pause
exit /b 0

:failed
echo.
echo Server failed to start. See the error message above.
pause
exit /b 1

:nonode
echo.
echo Node.js not found. Install it from https://nodejs.org/ and run this file again.
echo.
pause
exit /b 1
