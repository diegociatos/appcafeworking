# ============================================================================
# Le .env.d4sign.local e grava os secrets do D4Sign no Supabase (projeto linkado).
# Uso:  cd C:\dev\appcafe-main ; scripts\set-d4sign-secrets.ps1
# As chaves NUNCA aparecem no chat: ficam so no arquivo local e no Supabase.
# ============================================================================

$ErrorActionPreference = "Stop"
$arquivo = Join-Path $PSScriptRoot "..\.env.d4sign.local"

if (-not (Test-Path $arquivo)) {
  Write-Host "Nao achei $arquivo. Preencha o .env.d4sign.local primeiro." -ForegroundColor Red
  exit 1
}

# Le pares CHAVE=VALOR, ignorando comentarios e linhas vazias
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

# Obrigatorios minimos
if (-not $pares.ContainsKey("D4SIGN_TOKEN")) {
  Write-Host "Falta o D4SIGN_TOKEN (tokenAPI). Preencha e rode de novo." -ForegroundColor Red
  exit 1
}
if (-not $pares.ContainsKey("D4SIGN_COFRE")) {
  Write-Host "Falta o D4SIGN_COFRE (UUID do cofre). Preencha e rode de novo." -ForegroundColor Red
  exit 1
}

# Monta os argumentos CHAVE=VALOR
$args = @()
foreach ($k in $pares.Keys) { $args += "$k=$($pares[$k])" }

Write-Host "Gravando secrets no Supabase:" ($pares.Keys -join ", ") -ForegroundColor Cyan
& supabase secrets set @args

if ($LASTEXITCODE -eq 0) {
  Write-Host "`nOK! Secrets gravados. Pode me avisar 'pronto'." -ForegroundColor Green
} else {
  Write-Host "`nFalhou. Confira se o 'supabase' esta logado e o projeto linkado." -ForegroundColor Red
}
