<#
  Monta a distribuição da Contagem de Tráfego (só um zip, sem instalador) em build\:
    build\stage\Contagem de Trafego\   a pasta que vai no zip:
        Contagem.exe, LEIA-ME.txt, dados\ (vazia) e app\ (runtime\node.exe, server.js, src, public, migrations, node_modules)
    build\ContagemDeTrafego-<versão>.zip

  Uso:
    powershell -File scripts\package.ps1                            baixa o node.exe oficial (versão exata do .node-version) e confere o SHA-256
    powershell -File scripts\package.ps1 -NodeExe runtime\node.exe   usa um node.exe local, sem baixar

  Nada é instalado na máquina.
#>
param(
  [string]$NodeExe,
  [string]$NodeVersion = (Get-Content (Join-Path $PSScriptRoot '..\.node-version') -TotalCount 1).Trim().TrimStart('v')
)

$ErrorActionPreference = 'Stop'

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$build = Join-Path $raiz 'build'
$palco = Join-Path $build 'stage'
$stage = Join-Path $palco 'Contagem de Trafego'
$app = Join-Path $stage 'app'
$versao = (Get-Content (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json).version

function Passo($texto) { Write-Host "`n== $texto" -ForegroundColor Cyan }

function Executar($exe, [string[]]$argumentos) {
  & $exe @argumentos
  if ($LASTEXITCODE -ne 0) { throw "$exe falhou (código $LASTEXITCODE)." }
}

Passo "Versão ${versao}: preparando build\stage"
if (Test-Path $palco) { Remove-Item $palco -Recurse -Force }
New-Item -ItemType Directory -Force $app | Out-Null

# Só o que o programa precisa para rodar (sem test, docs, .github, dados, runtime)
foreach ($item in 'server.js', 'package.json', 'package-lock.json', 'src', 'migrations', 'public') {
  Copy-Item (Join-Path $raiz $item) $app -Recurse
}
Copy-Item (Join-Path $raiz 'LICENSE') $app
New-Item -ItemType Directory (Join-Path $stage 'dados') | Out-Null
Copy-Item (Join-Path $raiz 'scripts\leia-me.txt') (Join-Path $stage 'LEIA-ME.txt')

Passo 'Dependências de produção (npm ci --omit=dev)'
Push-Location $app
try { Executar 'npm' @('ci', '--omit=dev', '--no-audit', '--no-fund') } finally { Pop-Location }

Passo 'Node.js'
New-Item -ItemType Directory -Force (Join-Path $app 'runtime') | Out-Null
$destinoNode = Join-Path $app 'runtime\node.exe'

if ($NodeExe) {
  Copy-Item (Resolve-Path $NodeExe).Path $destinoNode
  Write-Host "Usando $NodeExe ($(& $destinoNode --version))"
} else {
  if ($NodeVersion -notmatch '^\d+\.\d+\.\d+$') { throw "O .node-version precisa ter a versão exata (ex.: 24.19.0), e não '$NodeVersion'." }
  $base = "https://nodejs.org/dist/v$NodeVersion"
  $temp = Join-Path ([IO.Path]::GetTempPath()) ('contagem-node-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory $temp | Out-Null
  try {
    $sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
    $linha = ($sums -split "`n") | Where-Object { $_ -match "\s(node-v$([regex]::Escape($NodeVersion))-win-x64\.zip)\s*`$" } | Select-Object -First 1
    if (-not $linha) { throw 'node-*-win-x64.zip não encontrado em SHASUMS256.txt' }
    $esperado, $nomeZip = ($linha.Trim() -split '\s+')

    $zipNode = Join-Path $temp $nomeZip
    Write-Host "Baixando $nomeZip"
    Invoke-WebRequest "$base/$nomeZip" -OutFile $zipNode -UseBasicParsing

    $obtido = (Get-FileHash $zipNode -Algorithm SHA256).Hash.ToLower()
    if ($obtido -ne $esperado.ToLower()) { throw "SHA-256 do $nomeZip não confere (esperado $esperado, obtido $obtido)." }
    Write-Host "SHA-256 conferido: $obtido"

    Expand-Archive $zipNode -DestinationPath $temp
    Copy-Item (Join-Path $temp ($nomeZip -replace '\.zip$', '') | Join-Path -ChildPath 'node.exe') $destinoNode
  } finally {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Passo 'Lançador (Contagem.exe)'
Executar 'powershell' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $raiz 'launcher\build.ps1'), '-Saida', (Join-Path $stage 'Contagem.exe'))

Passo 'Zip'
$zip = Join-Path $build "ContagemDeTrafego-$versao.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }

# A pasta dados\ vazia vai no zip: é onde o programa guarda o banco, as cópias e os logs
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($palco, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
Write-Host "Gerado: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
