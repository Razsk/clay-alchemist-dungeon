@echo off
setlocal
cd /d "%~dp0"

set PORT=4173
set URL=http://127.0.0.1:%PORT%/

where py >nul 2>nul
if %errorlevel%==0 (
  echo Starting Clay Alchemist Dungeon with Python launcher on %URL% ...
  start "" "%URL%"
  py -3 -m http.server %PORT% --directory dist
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  echo Starting Clay Alchemist Dungeon with Python on %URL% ...
  start "" "%URL%"
  python -m http.server %PORT% --directory dist
  goto :eof
)

where npx >nul 2>nul
if %errorlevel%==0 (
  echo Starting Clay Alchemist Dungeon with Node.js (npx serve) on %URL% ...
  start "" "%URL%"
  npx --yes serve dist -l %PORT%
  goto :eof
)

echo Neither Python 3 nor Node.js (npx) was found on your PATH.
echo Please install Python 3 (https://www.python.org/) or Node.js (https://nodejs.org/), then double-click this script again.
pause
