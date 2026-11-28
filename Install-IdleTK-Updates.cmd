@echo off
setlocal
set "METER_SETUP=%USERPROFILE%\Documents\ChatGPT\idletk\idletk-app\tools\Update-InstalledMeter.ps1"
if not exist "%METER_SETUP%" set "METER_SETUP=%~dp0tools\Update-InstalledMeter.ps1"
if not exist "%METER_SETUP%" (
    echo The IdleTK development checkout could not be found.
    pause
    exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%METER_SETUP%"
if errorlevel 1 (
    pause
    exit /b 1
)
pause
