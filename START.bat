@echo off
title Music Video Studio - Starting...
cd /d "%~dp0"

echo ========================================
echo   Music Video Studio
echo ========================================
echo.

:: Check if node_modules exists
if not exist "node_modules" (
    echo [*] Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Failed to install dependencies!
        pause
        exit /b 1
    )
    echo [OK] Dependencies installed.
    echo.
)

echo [*] Starting development server...
echo [*] The app will open in your browser shortly.
echo [*] Press Ctrl+C in this window to stop the server.
echo.

start "" "http://localhost:3000"
call npm run dev
