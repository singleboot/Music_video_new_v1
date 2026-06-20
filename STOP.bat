@echo off
title Music Video Studio - Stopping...

echo ========================================
echo   Stopping Music Video Studio
echo ========================================
echo.

:: Kill any node processes running on port 3000
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    echo [*] Killing process PID: %%a
    taskkill /PID %%a /F >nul 2>&1
)

:: Also kill any vite dev server processes
taskkill /IM "node.exe" /FI "WINDOWTITLE eq Music Video Studio*" /F >nul 2>&1

echo [OK] Music Video Studio stopped.
echo.
timeout /t 2 >nul
