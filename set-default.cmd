@echo off
rem ===========================================================
rem  Register mdbox as the handler for .md / .markdown files.
rem  (ASCII only - cmd.exe reads .cmd as ANSI/GBK on Chinese
rem  Windows, so non-ASCII here would corrupt parsing.)
rem
rem  usage:  set-default.cmd          register the ProgID
rem          set-default.cmd confirm  register, then open the Windows
rem                                  "open with" dialog so the last
rem                                  confirmation can be clicked
rem          set-default.cmd unset    undo, restore previous handler
rem          set-default.cmd dryrun   show what would be written
rem
rem  Everything is written under HKCU, so no admin rights are
rem  needed. Obsidian's own ProgID is not modified.
rem
rem  Windows protects the per-user default-app choice (UserChoice)
rem  so that no program can change it silently. Registering the
rem  ProgID is automatic; the final confirmation is one click.
rem ===========================================================
setlocal
cd /d "%~dp0"

set "PS_ARGS="
if /i "%~1"=="unset"   set "PS_ARGS=-Unregister"
if /i "%~1"=="undo"    set "PS_ARGS=-Unregister"
if /i "%~1"=="dryrun"  set "PS_ARGS=-DryRun"
if /i "%~1"=="dry"     set "PS_ARGS=-DryRun"
if /i "%~1"=="confirm" set "PS_ARGS=-PromptUser"
if /i "%~1"=="prompt"  set "PS_ARGS=-PromptUser"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\set-file-association.ps1" %PS_ARGS%
set "CODE=%ERRORLEVEL%"

echo.
if not "%CODE%"=="0" (
  echo [x] failed, exit code %CODE%
  echo     try running this in a console:
  echo     powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\set-file-association.ps1"
)
pause
endlocal
