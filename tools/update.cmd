@echo off
rem 雙擊執行 update.ps1：列出 GitHub 上的版本，選一個來更新或退版。
rem 參數會原樣傳給 update.ps1，例如：update.cmd -Version v0.1.0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update.ps1" %*
pause
