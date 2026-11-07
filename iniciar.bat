@echo off
chcp 65001 >nul
title Contagem de Trafego - servidor
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode de novo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias pela primeira vez...
  call npm install --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node --disable-warning=ExperimentalWarning server.js %*
pause
