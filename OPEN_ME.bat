@echo off
setlocal enabledelayedexpansion
title WhatsApp Automation Hub - SkillSpot.in
cd /d "%~dp0"

:: Set Colors (Light Blue/Cyan text on Black for a premium feel)
color 0B

:MENU
cls
echo ============================================================
echo   WHATSAPP AUTOMATION SYSTEM - ONE-CLICK HUB
echo ============================================================
echo   Support: SkillSpot.in ^| Contact: +91 9074854599
echo ============================================================
echo.
echo.
echo   [1] START SYSTEM (Daily Use)
echo       - Best for starting the tool every day.
echo.
echo   [2] INSTALL DESKTOP ICON (Silent Mode)
echo       - Adds a "Native App" shortcut (No CMD window).
echo.
echo   [3] RE-GENERATE STANDALONE APP (.EXE)
echo       - Updates your portable application file.
echo.
echo   [4] ADVANCED: EMERGENCY REPAIR
echo       - Re-installs libraries and clears memory.
echo.
echo   [5] SETUP AUTO-START (ON COMPUTER BOOT)
echo       - App starts automatically when you turn on PC.
echo.
echo   [6] EXIT
echo.
echo ============================================================
set /p choice="Type a number [1-6] and press Enter: "

if "%choice%"=="1" goto RUN_SYSTEM
if "%choice%"=="2" goto INSTALL_SHORTCUT
if "%choice%"=="3" goto BUILD_EXE
if "%choice%"=="4" goto REPAIR
if "%choice%"=="5" goto SETUP_AUTOSTART
if "%choice%"=="6" exit
goto MENU

:INSTALL_SHORTCUT
echo.
echo [!] Creating Premium Desktop Shortcut...
set ShortcutPath="%userprofile%\Desktop\WhatsApp_Automation.lnk"
set TargetPath="%~dp0WhatsApp_Automation.vbs"
set IconPath="%~dp0favicon.png"
if not exist "%~dp0WhatsApp_Automation_App.exe" (
    echo [ERROR] Build the EXE first (Option 3)!
    pause
    goto MENU
)
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%ShortcutPath%');$s.TargetPath='%TargetPath%';$s.IconLocation='%SystemRoot%\System32\shell32.dll,220';$s.Save()"
echo SUCCESS: Check your desktop for 'WhatsApp_Automation'!
echo Tip: Clicking this will launch the app SILENTLY (No CMD window).
timeout /t 5 >nul
goto MENU

:RUN_SYSTEM
echo.
echo [1/3] Verifying files...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is NOT installed! 
    echo Please install it from: https://nodejs.org/
    pause
    goto MENU
)

:: Auto-install if libraries missing (Installer behavior)
if not exist "server\node_modules\" (
    echo [!] First time setup detected. Installing libraries...
    goto REPAIR_SILENT
)

:START_ENGINE
echo [2/3] Preparing workspace...
taskkill /F /IM node.exe >nul 2>&1
timeout /t 1 >nul

echo [3/3] Powering Up System...
cd server
start "WhatsApp-SERVER" /min cmd /c "npm start"
cd ..

echo.
echo Success! Your system is waking up.
echo Opening your Dashboard in 5 seconds...
timeout /t 5 >nul
start http://localhost:5000
goto MENU

:BUILD_EXE
echo.
echo ============================================================
echo   BUILDING STANDALONE APP (.EXE)
echo ============================================================
echo.

echo [STEP 1] Building Dashboard UI...
cd client
call npm install
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [!!!] Error building UI. Check connection.
    pause
    cd ..
    goto MENU
)
cd ..

echo [STEP 2] Packaging Resources...
if exist "server\dist" rd /s /q "server\dist"
mkdir "server\dist"
robocopy "client\dist" "server\dist" /E /NFL /NDL /NJH /NJS /nc /ns /np >nul

echo [STEP 3] Converting to Standalone App...
taskkill /F /IM WhatsApp_Automation_App.exe >nul 2>&1
cd server
call npm install
echo Packaging... (This may take 1-2 minutes)
call npx -y pkg . --targets node18-win-x64 --output ..\WhatsApp_Automation_App.exe
if %errorlevel% neq 0 (
    echo.
    echo [!!!] Packaging failed.
    pause
    cd ..
    goto MENU
)
cd ..

echo.
echo ============================================================
echo   SUCCESS! 'WhatsApp_Automation_App.exe' is ready.
echo   You can copy this file to any computer to run.
echo ============================================================
pause
goto MENU

:SETUP_AUTOSTART
echo.
echo [!] Setting up Auto-Start on System Boot...
set StartupPath="%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\WhatsApp_Automation.lnk"
set TargetPath="%~dp0WhatsApp_Automation.vbs"
set IconPath="%~dp0favicon.png"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%StartupPath%');$s.TargetPath='%TargetPath%';$s.IconLocation='%SystemRoot%\System32\shell32.dll,220';$s.Save()"
echo.
echo SUCCESS: WhatsApp Automation will now start when Windows boots!
echo Note: It will run SILENTLY in the background.
pause
goto MENU

:REPAIR
echo.
echo [!] Performing Deep Repair...
:REPAIR_SILENT
echo [1/2] Syncing UI dependencies...
cd client
if exist "node_modules" rd /s /q "node_modules"
if exist "dist" rd /s /q "dist"
call npm install
cd ..

echo [2/2] Syncing Server dependencies...
cd server
if exist "node_modules" rd /s /q "node_modules"
if exist "dist" rd /s /q "dist"
call npm install
cd ..

echo DONE: System has been refreshed.
if "%choice%"=="1" goto START_ENGINE
pause
goto MENU
