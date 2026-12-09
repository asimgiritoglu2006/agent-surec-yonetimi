@echo off
rem ======================================================================
rem  AGENT SUNUM BASLATICI
rem  1) WampServer kapaliysa acar ve MySQL hazir olana kadar bekler
rem  2) Kodlari Visual Studio Code'da acar
rem  3) Agent sunucusunu baslatir, siteyi tarayicida acar (Baslat.ps1)
rem ======================================================================
chcp 65001 > nul
title Agent Sunum Baslatici
cd /d "%~dp0"

tasklist /FI "IMAGENAME eq wampmanager.exe" | find /I "wampmanager.exe" > nul
if errorlevel 1 (
  echo [BILGI] WampServer baslatiliyor...
  start "" "C:\wamp64\wampmanager.exe"
) else (
  echo [BILGI] WampServer zaten acik.
)

echo [BILGI] MySQL hazir olana kadar bekleniyor...
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){if(Test-NetConnection 127.0.0.1 -Port 3306 -InformationLevel Quiet -WarningAction SilentlyContinue){exit 0};Start-Sleep 2};exit 1"
if errorlevel 1 (
  echo [UYARI] MySQL 60 saniyede acilmadi. Wamp simgesinin yesil oldugunu kontrol edin.
) else (
  echo [TAMAM] MySQL calisiyor.
)

if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" (
  start "" "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" "%~dp0."
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Baslat.ps1"
pause
