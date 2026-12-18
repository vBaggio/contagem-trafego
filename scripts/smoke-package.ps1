<#
  Teste de fumaça do pacote: sobe o servidor de dentro de build\stage\Contagem de Trafego\app (o que vai no zip),
  com um banco temporário, e confere que ele responde. Rode depois de scripts\package.ps1.

  Confere:
    GET /api/servidor      devolve a versão do package.json
    GET /domain/faixas.js  é servido (src\domain vai no zip e o navegador importa dele)

  Uso:
    powershell -File scripts\smoke-package.ps1
    powershell -File scripts\smoke-package.ps1 -Porta 18081

  O processo do servidor é sempre encerrado no fim, mesmo quando a conferência falha.
#>
param(
  [int]$Porta = 18080
)

$ErrorActionPreference = 'Stop'

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$app = Join-Path $raiz 'build\stage\Contagem de Trafego\app'
$nodeExe = Join-Path $app 'runtime\node.exe'
$esperada = (Get-Content (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json).version

if (-not (Test-Path $nodeExe)) { throw "Pacote não encontrado em $app. Rode scripts\package.ps1 antes." }

$temp = Join-Path ([IO.Path]::GetTempPath()) ('contagem-fumaca-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $temp | Out-Null
$saida = Join-Path $temp 'saida.log'
$erro = Join-Path $temp 'erro.log'
$base = "http://127.0.0.1:$Porta"
$processo = $null

try {
  $argumentos = @('--disable-warning=ExperimentalWarning', ('"{0}"' -f (Join-Path $app 'server.js')), "--porta=$Porta", ('--banco="{0}"' -f (Join-Path $temp 'fumaca.db')))
  $processo = Start-Process $nodeExe -ArgumentList $argumentos -WorkingDirectory $app -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $saida -RedirectStandardError $erro

  $info = $null
  for ($i = 0; $i -lt 60 -and -not $info; $i++) {
    if ($processo.HasExited) { break }
    Start-Sleep -Milliseconds 250
    try { $info = Invoke-RestMethod "$base/api/servidor" -TimeoutSec 5 } catch { $info = $null }
  }

  if (-not $info) {
    $log = (Get-Content $saida, $erro -ErrorAction SilentlyContinue) -join "`n"
    throw "O servidor do pacote não respondeu em $base.`n$log"
  }
  if ($info.versao -ne $esperada) { throw "Versão do pacote '$($info.versao)', esperada '$esperada'." }
  Write-Host "GET /api/servidor: versão $($info.versao)"

  $faixas = Invoke-WebRequest "$base/domain/faixas.js" -UseBasicParsing -TimeoutSec 5
  if ($faixas.StatusCode -ne 200 -or $faixas.Content.Length -lt 100) { throw '/domain/faixas.js não foi servido.' }
  Write-Host "GET /domain/faixas.js: $($faixas.Content.Length) caracteres"

  Write-Host 'Teste de fumaça do pacote: OK' -ForegroundColor Green
} finally {
  if ($processo -and -not $processo.HasExited) { Stop-Process -Id $processo.Id -Force -ErrorAction SilentlyContinue; $processo.WaitForExit(5000) | Out-Null }
  Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
}
