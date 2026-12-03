# Libera o Claude Code a publicar banco (db push) e funcoes do Supabase neste projeto.
# So acrescenta 3 regras em .claude\settings.local.json; o resto fica igual.
#
#   powershell -ExecutionPolicy Bypass -File C:\dev\appcafe\scripts\liberar-deploy-supabase.ps1
#
# Para desfazer: apague as 3 linhas "supabase ..." desse arquivo.

$arquivo = 'C:\dev\appcafe\.claude\settings.local.json'
$regras = @(
  'PowerShell(supabase db push:*)',
  "PowerShell('y' | supabase db push:*)",
  'PowerShell(supabase functions deploy:*)'
)

$cfg = Get-Content $arquivo -Raw -Encoding UTF8 | ConvertFrom-Json
$atuais = @($cfg.permissions.allow)
$novas = $regras | Where-Object { $atuais -notcontains $_ }
if (-not $novas) { Write-Host 'OK: as regras ja estavam liberadas.' -ForegroundColor Green; exit 0 }

Copy-Item $arquivo "$arquivo.bak" -Force
$cfg.permissions.allow = $atuais + $novas
$json = $cfg | ConvertTo-Json -Depth 10
[IO.File]::WriteAllText($arquivo, $json, (New-Object Text.UTF8Encoding $false))

Write-Host "OK: $($novas.Count) regra(s) adicionada(s). Copia do arquivo anterior em settings.local.json.bak" -ForegroundColor Green
Write-Host 'Volte ao Claude e diga "pronto".'
