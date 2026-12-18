<#
  Compila o lançador (Contagem.exe) com o csc.exe do .NET Framework 4.x que já vem no Windows.
  Não precisa instalar nada. O csc desse Framework só entende C# 5: sem $"...", =>, ?. e nameof.

  Uso:  powershell -File launcher\build.ps1 [-Saida build\Contagem.exe]
#>
param(
  [string]$Saida = (Join-Path $PSScriptRoot '..\build\Contagem.exe')
)

$ErrorActionPreference = 'Stop'

$raiz = Resolve-Path (Join-Path $PSScriptRoot '..')
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe do .NET Framework 4 não encontrado.' }

$icone = Join-Path $raiz 'assets\icone.ico'
if (-not (Test-Path $icone)) { throw "Ícone não encontrado: $icone (gere com: node scripts/make-icon.mjs)" }

$pastaSaida = Split-Path -Parent ([IO.Path]::GetFullPath($Saida))
New-Item -ItemType Directory -Force $pastaSaida | Out-Null
$saidaCompleta = Join-Path (Resolve-Path $pastaSaida) (Split-Path -Leaf $Saida)

& $csc /nologo /target:winexe /optimize+ /codepage:65001 `
  "/out:$saidaCompleta" "/win32icon:$icone" "/win32manifest:$(Join-Path $PSScriptRoot 'app.manifest')" `
  /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
  (Join-Path $PSScriptRoot 'Contagem.cs')

if ($LASTEXITCODE -ne 0) { throw "A compilação falhou (código $LASTEXITCODE)." }

Write-Host "Gerado: $saidaCompleta ($([math]::Round((Get-Item $saidaCompleta).Length / 1KB)) KB)"
