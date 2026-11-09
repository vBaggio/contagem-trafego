@echo off
chcp 65001 >nul
title Contagem de Trafego - servidor
cd /d "%~dp0"

rem ---------------------------------------------------------------------------
rem Versao portatil: se a pasta "runtime" tiver node.exe e ffprobe.exe, usa eles
rem (nao precisa instalar nada no computador). Senao, usa os instalados.
rem ---------------------------------------------------------------------------
set "NODE=node"
if exist "%~dp0runtime\node.exe" (
  set "NODE=%~dp0runtime\node.exe"
  set "PATH=%~dp0runtime;%PATH%"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js nao encontrado.
    echo Copie a pasta "runtime" junto com o programa, ou instale o Node.js LTS em https://nodejs.org
    pause
    exit /b 1
  )
)

where ffprobe >nul 2>nul
if errorlevel 1 (
  echo Aviso: ffprobe nao encontrado. O programa abre, mas nao consegue ler pastas de videos novas.
  echo Copie a pasta "runtime" com o ffprobe.exe junto com o programa.
  echo.
)

if not exist node_modules (
  where npm >nul 2>nul
  if errorlevel 1 (
    echo A pasta "node_modules" nao veio junto com o programa e o npm nao esta instalado.
    echo Copie a pasta do programa inteira, com "node_modules" e "runtime".
    pause
    exit /b 1
  )
  echo Instalando dependencias pela primeira vez...
  call npm install --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

"%NODE%" --disable-warning=ExperimentalWarning server.js %*
pause
