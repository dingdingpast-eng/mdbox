@echo off
rem ===========================================================
rem  mdbox launcher  (ASCII only - see note below)
rem
rem  NOTE: cmd.exe reads .cmd as ANSI/GBK on Chinese Windows.
rem  This file is deliberately pure ASCII so it cannot be
rem  mis-parsed. Do not add Chinese text here.
rem
rem  usage:  start.cmd          try normal, auto-retry in safe mode
rem          start.cmd safe     safe mode directly (skip normal attempt)
rem          start.cmd debug    console stays open, raw Electron output
rem ===========================================================
setlocal
cd /d "%~dp0"

set "LOG=%~dp0startup.log"
rem A stale ELECTRON_RUN_AS_NODE makes electron.exe behave like plain node,
rem where require('electron') returns a path string instead of the API. The
rem symptom is "Cannot read properties of undefined (reading
rem 'registerSchemesAsPrivileged')" at startup.
set "ELECTRON_RUN_AS_NODE="
set "ELECTRON_ENABLE_LOGGING=1"
set "EXE=node_modules\electron\dist\electron.exe"

echo. > "%LOG%"
echo ==== mdbox launcher %DATE% %TIME% ==== >> "%LOG%"
echo cwd : %CD% >> "%LOG%"
echo args: %* >> "%LOG%"

echo ============================================================
echo   mdbox  launcher
echo ============================================================
echo   log: %LOG%
echo.

rem ---------- node ----------
set "NODE_EXE=node"
where node >nul 2>nul
if not errorlevel 1 goto :node_ok
if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" (
  set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
  goto :node_ok
)
echo [x] node.exe not found.
echo     Install Node.js or add it to PATH.
echo [x] node missing >> "%LOG%"
goto :failed
:node_ok
echo [1/5] node: %NODE_EXE%
echo node: %NODE_EXE% >> "%LOG%"
"%NODE_EXE%" -v >> "%LOG%" 2>&1

rem ---------- dependencies ----------
if exist "node_modules\markdown-it\package.json" goto :deps_ok
echo [2/5] installing dependencies (first run)...
echo installing deps >> "%LOG%"
call pnpm install >> "%LOG%" 2>&1
if errorlevel 1 call npm install >> "%LOG%" 2>&1
:deps_ok

rem ---------- electron runtime ----------
if exist "%EXE%" goto :electron_ok
echo [3/5] downloading electron runtime (first run, ~120MB)...
echo downloading electron >> "%LOG%"
set "electron_config_cache=%~dp0.cache\electron"
"%NODE_EXE%" scripts\ensure-electron.js >> "%LOG%" 2>&1
:electron_ok
if exist "%EXE%" goto :electron_ready
echo [x] electron runtime missing.
echo [x] electron runtime missing >> "%LOG%"
goto :failed
:electron_ready
echo [3/5] electron runtime: OK

rem ---------- renderer bundle ----------
if exist "renderer\dist\app.bundle.js" goto :bundle_ok
echo [4/5] building renderer bundle...
echo building renderer >> "%LOG%"
"%NODE_EXE%" scripts\build-renderer.js >> "%LOG%" 2>&1
:bundle_ok
if exist "renderer\dist\app.bundle.js" goto :bundle_ready
echo [x] renderer bundle missing. Run: pnpm build
echo [x] bundle missing >> "%LOG%"
goto :failed
:bundle_ready
echo [4/5] renderer bundle: OK

rem ---------- choose mode ----------
if /i "%~1"=="safe"  goto :run_safe
if /i "%~1"=="debug" goto :run_debug

rem default: hand off to the VBS launcher, console closes immediately
echo [5/5] starting (no console window)...
if exist "mdbox.vbs" (
  start "" wscript.exe "%~dp0mdbox.vbs"
  exit /b 0
)
goto :run_normal

:run_debug
echo [5/5] debug mode: console stays open, all output below
rem NOTE: electron is a GUI-subsystem app, its stderr goes straight to the
rem attached console and BYPASSES file redirection. So do not redirect here.
echo --- launch debug ---
"%EXE%" . --debug
echo.
echo debug exit=%ERRORLEVEL%
echo debug exit=%ERRORLEVEL% >> "%LOG%"
pause
goto :end

:run_normal
echo [5/5] starting...
echo --- launch normal --- >> "%LOG%"
"%EXE%" . >> "%LOG%" 2>&1
set "CODE=%ERRORLEVEL%"
echo normal exit=%CODE% >> "%LOG%"
if "%CODE%"=="0" goto :clean_exit
echo.
echo [!] normal launch failed (code %CODE%), retrying in safe mode...
echo [!] normal failed, retrying safe >> "%LOG%"
goto :run_safe

:run_safe
echo [5/5] starting in safe mode (no GPU, no chromium sandbox)...
echo --- launch safe --- >> "%LOG%"
"%EXE%" . --no-sandbox --disable-gpu --disable-software-rasterizer >> "%LOG%" 2>&1
set "CODE=%ERRORLEVEL%"
echo safe exit=%CODE% >> "%LOG%"
if "%CODE%"=="0" goto :clean_exit

echo.
echo ============================================================
echo   FAILED - exit code %CODE%
echo ============================================================
echo.
goto :failed

:clean_exit
echo.
echo mdbox closed.
echo Full log: %LOG%
timeout /t 2 >nul
goto :end

:failed
echo.
echo ---- last 40 lines of startup.log ----
echo.
powershell -NoProfile -Command "Get-Content -LiteralPath '%LOG%' -Tail 40"
echo.
echo ---- end of log ----
echo.
echo Things to try:
echo   1. start.cmd safe
echo   2. antivirus: allow electron.exe
echo   3. send me startup.log and .cache\boot.log
echo.
pause

:end
endlocal
