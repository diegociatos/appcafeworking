-- Backup do saneamento de datas ficou exposto pela API pública (sem RLS).
-- Só o servidor precisa dele. Já aplicada em produção em 24/12/2026.
alter table if exists public.saneamento_backup_datas enable row level security;
do $$ begin
  if to_regclass('public.saneamento_backup_datas') is not null then
    revoke all on table public.saneamento_backup_datas from anon, authenticated;
  end if;
end $$;
