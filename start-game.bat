@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18+ first: https://nodejs.org/
  pause
  exit /b 1
)
if exist "assets-pack\portraits.zip" (
  echo [0/3] Unpacking art assets...
  node scripts\unpack-assets.mjs
  if errorlevel 1 (
    echo [ERROR] Failed to unpack assets. Please run: node scripts\unpack-assets.mjs
    pause
    exit /b 1
  )
)
node scripts\launch.mjs
if errorlevel 1 pause
