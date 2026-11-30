# ============================================================================
# Lista os cofres do D4Sign com o UUID ao lado, lendo o tokenAPI do
# .env.d4sign.local. Use pra achar o UUID do cofre CafeWorking.
# Uso:  cd C:\dev\appcafe-main ; scripts\listar-cofres-d4sign.ps1
# ============================================================================

$ErrorActionPreference = "Stop"
$arquivo = Join-Path $PSScriptRoot "..\.env.d4sign.local"

if (-not (Test-Path $arquivo)) {
  Write-Host "Preencha o .env.d4sign.local com o D4SIGN_TOKEN primeiro." -ForegroundColor Red
  exit 1
}

$pares = @{}
foreach ($linha in Get-Content $arquivo) {
  $l = $linha.Trim()
  if ($l -eq "" -or $l.StartsWith("#")) { continue }
  $i = $l.IndexOf("=")
  if ($i -lt 1) { continue }
  $k = $l.Substring(0, $i).Trim()
  $v = $l.Substring($i + 1).Trim()
  if ($v -ne "") { $pares[$k] = $v }
}

if (-not $pares.ContainsKey("D4SIGN_TOKEN")) {
  Write-Host "Falta o D4SIGN_TOKEN no arquivo." -ForegroundColor Red
  exit 1
}

$base  = if ($pares.ContainsKey("D4SIGN_BASE")) { $pares["D4SIGN_BASE"] } else { "https://sandbox.d4sign.com.br/api/v1" }
$token = $pares["D4SIGN_TOKEN"]
$crypt = if ($pares.ContainsKey("D4SIGN_CRYPT")) { $pares["D4SIGN_CRYPT"] } else { "" }

$url = "$base/safes?tokenAPI=$token"
if ($crypt -ne "") { $url += "&cryptKey=$crypt" }

Write-Host "Consultando cofres em $base ..." -ForegroundColor Cyan
try {
  $resp = Invoke-RestMethod -Uri $url -Method Get
} catch {
  Write-Host "Falhou a consulta. Confira o token e o ambiente (sandbox x producao)." -ForegroundColor Red
  Write-Host $_.Exception.Message
  exit 1
}

Write-Host "`n--- Seus cofres ---" -ForegroundColor Green
foreach ($c in $resp) {
  $uuid = $c.'uuid-safe'; if (-not $uuid) { $uuid = $c.uuidSafe }
  $nome = $c.'name-safe'; if (-not $nome) { $nome = $c.name }
  Write-Host ("{0,-40}  {1}" -f $nome, $uuid)
}
Write-Host "`nCopie o UUID do cofre CafeWorking e cole em D4SIGN_COFRE no .env.d4sign.local." -ForegroundColor Yellow
