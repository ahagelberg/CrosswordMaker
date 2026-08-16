@echo off
REM start.cmd - Start the bildkryss maker local server.
REM Opens http://localhost:8080 in the default browser after starting.
cd /d "%~dp0"
start "" http://localhost:3333
node server.mjs
