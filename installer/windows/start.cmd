@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "DATA_DIR=%LOCALAPPDATA%\GestaoDeAtivosTI\data"
set "UPLOAD_DIR=%LOCALAPPDATA%\GestaoDeAtivosTI\uploads"
set "DB_PATH="
set "HOST=127.0.0.1"
set "PORT=3040"
set "NODE_ENV="
set "NODE_OPTIONS="
set "NODE_PATH="
set "TRUST_PROXY="

".\node.exe" server\setup.js --check
if errorlevel 4 goto failed
if errorlevel 3 (
    ".\node.exe" server\setup.js
    if errorlevel 1 goto failed
) else if errorlevel 1 (
    goto failed
)

echo Mantenha esta janela aberta para usar o sistema. Para parar, feche-a.
".\node.exe" server\index.js --open
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo O sistema nao iniciou. Leia a mensagem acima e tente novamente.
pause
exit /b 1
