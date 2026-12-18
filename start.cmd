@echo off
cd /d "%~dp0"
node tools\start.js
if errorlevel 1 pause
