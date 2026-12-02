-- ============================================================================
-- CafeWorking · Co-acesso do cliente (mais de um e-mail com acesso ao sistema)
--
-- PEDIDO
--   "Tem como colocar a opção de mais um e-mail com acesso ao sistema?"
--   Hoje cada cliente tem UM e-mail principal = login (Auth) e o RLS escopa os
--   dados do cliente por `e-mail do registro = e-mail do JWT`. Os
--   `clientes.emails_adicionais` são só CÓPIA FINANCEIRA — não dão login nem
--   acesso. Para um segundo e-mail LOGAR e ver a conta inteira, é preciso:
--     1) ele ter login (Auth) + vínculo unidade_members role 'cliente'  → Edge;
--     2) o RLS passar a reconhecê-lo como "o mesmo cliente".
--
-- DESENHO (contido e central)
--   • Tabela cliente_logins: mapeia e-mail extra → cliente (co-acesso).
--   • Função public.email_do_acesso(candidato): devolve TRUE se o login atual
--     pode agir como o cliente cujo e-mail principal é `candidato` — ou porque
--     é o próprio e-mail do login, ou porque é um co-acesso ativo mapeado.
--     É SECURITY DEFINER (lê clientes/cliente_logins ignorando RLS → sem
--     recursão com as policies abaixo) e normaliza em minúsculas dos dois lados.
--   • Troca drop-in nas policies do cliente: onde havia
--       X = (auth.jwt() ->> 'email')          → public.email_do_acesso(X)
--       lower(X) = lower(auth.jwt() ->> 'email') → public.email_do_acesso(X)
--       c.email = (auth.jwt() ->> 'email')     → public.email_do_acesso(c.email)
--     Nada de staff/admin/financeiro/contabilidade muda; só o ramo do cliente
--     fica mais amplo. As definições recriadas abaixo são as AUTORITATIVAS
--     (as mais recentes de cada tabela — p.ex. blindar_financeiro vence
--     rls_por_papel para cobranças/boletos/notas/notificações).
--
-- SEGURANÇA
--   • O co-acesso NÃO é escrito pelo cliente: só pela Edge convidar-coacesso
--     (service_role). authenticated não escreve em cliente_logins.
--   • Revogar = ativo=false (o login do Auth é mantido; sem o mapeamento ativo,
--     o email_do_acesso volta a NÃO reconhecer, e a pessoa cai numa conta vazia).
--   • Falha fechada: se uma policy de produção estiver com nome fora deste
--     catálogo (mudança fora de migration), o co-acesso simplesmente não verá
--     aquela tabela — nunca vê a mais.
--
-- Preferências de notificação (preferencias_notificacao e cliente_notif_prefs)
-- NÃO entram: são preferências por e-mail de login, cada acesso mantém as suas.
--
-- Idempotente.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Tabela de co-acesso
-- ----------------------------------------------------------------------------
create table if not exists public.cliente_logins (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  text not null references public.clientes (id) on delete cascade,
  unidade_id  text not null,
  login_email text not null check (login_email = lower(btrim(login_email)) and login_email like '%@%'),
  user_id     uuid,
  ativo       boolean not null default true,
  criado_por  uuid,
  criado_em   timestamptz not null default now(),
  revogado_em timestamptz,
  unique (cliente_id, login_email)
);

create index if not exists cliente_logins_email_idx
  on public.cliente_logins (login_email) where ativo;
create index if not exists cliente_logins_cliente_idx
  on public.cliente_logins (cliente_id);

comment on table public.cliente_logins is
  'E-mails extras com acesso de LOGIN à conta de um cliente (co-acesso). Diferente de clientes.emails_adicionais, que é só cópia financeira.';

alter table public.cliente_logins enable row level security;
revoke all on public.cliente_logins from public, anon, authenticated;
grant select on public.cliente_logins to authenticated;
grant all on public.cliente_logins to service_role;

-- staff/admin da unidade vê os co-acessos; o próprio co-acesso vê o seu vínculo.
drop policy if exists "cliente_logins: select por papel" on public.cliente_logins;
create policy "cliente_logins: select por papel" on public.cliente_logins for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or lower(login_email) = lower(auth.jwt() ->> 'email')
  );
-- Sem policy de escrita: conceder/revogar passa só pela Edge (service_role).

-- ----------------------------------------------------------------------------
-- 2) Função central de resolução de acesso
-- ----------------------------------------------------------------------------
create or replace function public.email_do_acesso(candidato text)
returns boolean language sql security definer set search_path = public stable as $$
  select case
    when candidato is null or (auth.jwt() ->> 'email') is null then false
    when lower(candidato) = lower(auth.jwt() ->> 'email') then true
    else exists (
      select 1
      from public.cliente_logins cl
      join public.clientes c on c.id = cl.cliente_id
      where cl.ativo
        and lower(cl.login_email) = lower(auth.jwt() ->> 'email')
        and lower(c.email) = lower(candidato)
    )
  end;
$$;

revoke all on function public.email_do_acesso(text) from public, anon;
grant execute on function public.email_do_acesso(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3) Reescrita das policies do cliente (ramo do cliente → email_do_acesso)
-- ----------------------------------------------------------------------------

-- 3.1) clientes — SELECT (consolida os nomes históricos num só).
drop policy if exists "clientes: da unidade" on public.clientes;
drop policy if exists "clientes: select acesso" on public.clientes;
drop policy if exists "clientes: select por papel" on public.clientes;
create policy "clientes: select por papel" on public.clientes for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(email)
  );

-- clientes — UPDATE do próprio cadastro (co-acesso com os mesmos direitos).
drop policy if exists "clientes: edita o proprio" on public.clientes;
create policy "clientes: edita o proprio" on public.clientes for update
  using (public.email_do_acesso(email))
  with check (public.email_do_acesso(email));

-- 3.2) notificacoes — avisos de dinheiro só financeiro; cliente vê os seus.
drop policy if exists "notificacoes: select por papel" on public.notificacoes;
create policy "notificacoes: select por papel" on public.notificacoes for select
  using (
    public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or (
      public.is_unidade_staff(unidade_id)
      and evento not like 'boleto\_%'
      and evento not like 'cobranca\_%'
      and evento not like 'nfse\_%'
    )
    or public.email_do_acesso(destinatario)
  );

-- 3.3) boletos — cliente vê os próprios (documento = sacado).
drop policy if exists "boletos: select da unidade" on public.boletos;
drop policy if exists "boletos: select por papel" on public.boletos;
create policy "boletos: select por papel" on public.boletos for select
  using (
    public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or exists (
      select 1 from public.clientes c
      where public.email_do_acesso(c.email)
        and c.unidade_id = boletos.unidade_id
        and c.documento is not null
        and c.documento = boletos.sacado_documento
    )
  );

-- 3.4) cobrancas — cliente vê as próprias (e-mail ou documento).
drop policy if exists "cobrancas: select da unidade" on public.cobrancas;
drop policy if exists "cobrancas: select por papel" on public.cobrancas;
create policy "cobrancas: select por papel" on public.cobrancas for select
  using (
    public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or public.email_do_acesso(cliente_email)
    or exists (
      select 1 from public.clientes c
      where public.email_do_acesso(c.email)
        and c.unidade_id = cobrancas.unidade_id
        and c.documento is not null
        and c.documento = cobrancas.cliente_documento
    )
  );

-- 3.5) notas_fiscais — cliente vê as próprias (documento = tomador).
drop policy if exists "notas_fiscais: select da unidade" on public.notas_fiscais;
drop policy if exists "notas_fiscais: select por papel" on public.notas_fiscais;
create policy "notas_fiscais: select por papel" on public.notas_fiscais for select
  using (
    public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or exists (
      select 1 from public.clientes c
      where public.email_do_acesso(c.email)
        and c.unidade_id = notas_fiscais.unidade_id
        and c.documento is not null
        and c.documento = notas_fiscais.tomador_documento
    )
  );

-- 3.6) reservas — cliente vê as próprias.
drop policy if exists "reservas: select por papel" on public.reservas;
create policy "reservas: select por papel" on public.reservas for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.7) creditos_ledger — cliente vê os próprios.
drop policy if exists "creditos: select por papel" on public.creditos_ledger;
create policy "creditos: select por papel" on public.creditos_ledger for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.8) aceites_contrato — cliente vê os próprios.
drop policy if exists "aceites_contrato: select por papel" on public.aceites_contrato;
create policy "aceites_contrato: select por papel" on public.aceites_contrato for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.9) assinaturas — cliente vê as próprias.
drop policy if exists "assinaturas: select por papel" on public.assinaturas;
create policy "assinaturas: select por papel" on public.assinaturas for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.10) assinatura_documentos — cliente vê os próprios.
drop policy if exists "assinatura_documentos: select por papel" on public.assinatura_documentos;
create policy "assinatura_documentos: select por papel" on public.assinatura_documentos for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.11) aberturas — cliente vê as próprias.
drop policy if exists "aberturas: select por papel" on public.aberturas;
create policy "aberturas: select por papel" on public.aberturas for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.is_unidade_contabilidade(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.12) abertura_eventos — cliente vê os não-internos da própria abertura.
drop policy if exists "abertura_eventos: select por papel" on public.abertura_eventos;
create policy "abertura_eventos: select por papel" on public.abertura_eventos for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.is_unidade_contabilidade(unidade_id)
    or (
      not interno
      and exists (
        select 1 from public.aberturas a
        where a.id = abertura_eventos.abertura_id and public.email_do_acesso(a.cliente_email)
      )
    )
  );

-- 3.13) abertura_documentos — cliente vê os da própria abertura.
drop policy if exists "abertura_documentos: select por papel" on public.abertura_documentos;
create policy "abertura_documentos: select por papel" on public.abertura_documentos for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.is_unidade_contabilidade(unidade_id)
    or exists (
      select 1 from public.aberturas a
      where a.id = abertura_documentos.abertura_id and public.email_do_acesso(a.cliente_email)
    )
  );

-- 3.14) consumos_cafeteria — cliente vê os próprios.
drop policy if exists "consumos cafeteria: leitura por papel" on public.consumos_cafeteria;
create policy "consumos cafeteria: leitura por papel" on public.consumos_cafeteria for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.15) impressao_jobs — cliente vê os próprios.
drop policy if exists "impressao_jobs: leitura por papel" on public.impressao_jobs;
create policy "impressao_jobs: leitura por papel" on public.impressao_jobs for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );

-- 3.16) consumos_impressao — cliente vê os próprios.
drop policy if exists "consumos impressao: leitura por papel" on public.consumos_impressao;
create policy "consumos impressao: leitura por papel" on public.consumos_impressao for select
  using (
    public.is_platform_admin()
    or public.is_unidade_staff(unidade_id)
    or public.email_do_acesso(cliente_email)
  );
