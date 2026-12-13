@echo off
setlocal
set "NOAM_SHORTCUT_ROOT=%~dp0"
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $root=$env:NOAM_SHORTCUT_ROOT; $w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Noam.lnk')); $s.TargetPath=Join-Path $root 'Noam.exe'; $s.WorkingDirectory=$root; $s.IconLocation=(Join-Path $root 'Noam.ico')+',0'; $s.Description='Noam calculator'; $s.Save()"
if errorlevel 1 (echo Could not create Noam shortcut. & pause & exit /b 1)
