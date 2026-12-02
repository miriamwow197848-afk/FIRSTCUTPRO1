@echo off
chcp 65001 >nul
setlocal

echo ====================================================================
echo   First Cut Pro - Generador de Instalador Windows 11 (.exe x64)
echo   Motor GPU RTX (NVENC/NVDEC) + ProRes / DNxHR / AV1 / HEVC 10-bit
echo ====================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado en este PC.
  echo Descarga e instala Node.js LTS desde: https://nodejs.org
  echo Despues vuelve a ejecutar este archivo.
  pause
  exit /b 1
)

echo [1/4] Instalando dependencias del proyecto...
call npm install
if errorlevel 1 (
  echo [ERROR] Fallo npm install.
  pause
  exit /b 1
)

echo [2/4] Verificando Electron, electron-builder y FFmpeg nativo ^(NVENC/ProRes^)...
call npm install --no-save electron electron-builder ffmpeg-static
if errorlevel 1 (
  echo [ERROR] No se pudo instalar Electron / FFmpeg nativo.
  pause
  exit /b 1
)

echo [3/4] Compilando First Cut Pro...
call npm run build
if errorlevel 1 (
  echo [ERROR] Fallo la compilacion de la aplicacion.
  pause
  exit /b 1
)

echo [4/4] Creando instalador .exe para Windows 11 ^(x64^)...
call npx electron-builder --config electron-builder.yml --win
if errorlevel 1 (
  echo [ERROR] Fallo la creacion del instalador .exe.
  pause
  exit /b 1
)

echo.
echo ====================================================================
echo   INSTALADOR CREADO CORRECTAMENTE EN: release\
echo   Ejecuta el archivo Setup .exe para instalar First Cut Pro
echo   en el disco duro que elijas.
echo ====================================================================
echo.
if exist "release" start "" "release"
pause
