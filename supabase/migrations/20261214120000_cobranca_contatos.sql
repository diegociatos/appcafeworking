-- ============================================================================
-- Contatos de cobrança das cobranças do Asaas (Central de Cobranças)
--
-- Cada vez que o financeiro cobra um cliente (WhatsApp, e-mail, telefone) ou
-- recebe uma promessa de pagamento, fica registrado aqui: quem cobrou, quando,
-- por qual canal e até que dia o cliente prometeu pagar. É o equivalente, para
-- as cobranças da tabela `cobrancas`, do histórico que os lançamentos já têm
-- (app_state → lancamento.cobrancas[]).
--
-- Só financeiro da unidade e admin da plataforma leem e escrevem (mesma regra
-- da própria cobrança). Histórico: não há update nem delete.
-- ============================================================================

create table if not exists public.cobranca_contatos (
  id            uuid primary key default gen_random_uuid(),
  unidade_id    text not null,
  cobranca_id   uuid not null references public.cobrancas(id) on delete cascade,
  canal         text not null default 'whatsapp' check (canal in ('whatsapp', 'email', 'telefone', 'outro')),
  obs           text check (obs is null or length(obs) <= 1000),
  promessa_ate  date,
  por_usuario   uuid default auth.uid(),
  por_nome      text check (por_nome is null or length(por_nome) <= 120),
  criado_em     timestamptz not null default now()
);

create index if not exists cobranca_contatos_cobranca_idx on public.cobranca_contatos (cobranca_id, criado_em desc);
create index if not exists cobranca_contatos_promessa_idx on public.cobranca_contatos (unidade_id, promessa_ate) where promessa_ate is not null;

alter table public.cobranca_contatos enable row level security;

drop policy if exists "cobranca_contatos: select do financeiro" on public.cobranca_contatos;
create policy "cobranca_contatos: select do financeiro" on public.cobranca_contatos for select
  using (public.is_platform_admin() or public.is_unidade_financeiro(unidade_id));

-- a unidade do contato precisa ser a da cobrança (não dá para registrar contato em cobrança de outra unidade)
drop policy if exists "cobranca_contatos: insert do financeiro" on public.cobranca_contatos;
create policy "cobranca_contatos: insert do financeiro" on public.cobranca_contatos for insert
  with check (
    (public.is_platform_admin() or public.is_unidade_financeiro(unidade_id))
    and exists (select 1 from public.cobrancas c where c.id = cobranca_id and c.unidade_id = cobranca_contatos.unidade_id)
  );
