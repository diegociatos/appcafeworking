-- ============================================================================
-- Assinatura do contrato de parceria via D4Sign (gov.br).
--
-- parceiro_contratos: um registro por contrato enviado para assinatura, com o
-- uuid do documento no D4Sign, o status e o caminho do PDF assinado no Storage.
-- Alimentado pela função aprovar-parceiro (envio) e pela d4sign-webhook (status
-- + PDF assinado). Leitura: admin da plataforma e o próprio parceiro
-- (master/financeiro). Escrita: só service_role (edge functions).
--
-- Bucket PRIVADO contratos-assinados: guarda o PDF final assinado; servido por
-- URL assinada (service_role).
-- ============================================================================

create table if not exists public.parceiro_contratos (
  id              uuid primary key default gen_random_uuid(),
  conta_id        text not null references public.contas (id) on delete cascade,
  unidade_id      text,
  aceite_id       uuid,
  modelo_id       uuid,
  provider        text not null default 'd4sign',
  uuid_document   text,                       -- uuid do documento no D4Sign
  status          text not null default 'pendente',
  signer_email    text,
  signed_pdf_path text,                        -- caminho no bucket contratos-assinados
  erro            text,
  enviado_em      timestamptz,
  assinado_em     timestamptz,
  finalizado_em   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.parceiro_contratos drop constraint if exists parceiro_contratos_status_check;
alter table public.parceiro_contratos add constraint parceiro_contratos_status_check
  check (status in ('pendente', 'enviado', 'assinado', 'finalizado', 'cancelado', 'erro'));

-- o webhook reenviado não duplica: um registro por documento do D4Sign
create unique index if not exists parceiro_contratos_uuid_document_uk
  on public.parceiro_contratos (uuid_document) where uuid_document is not null;
create index if not exists parceiro_contratos_conta_idx
  on public.parceiro_contratos (conta_id, created_at desc);

comment on table public.parceiro_contratos is 'Contrato de parceria enviado ao D4Sign para assinatura (gov.br); status e PDF assinado.';

alter table public.parceiro_contratos enable row level security;

drop policy if exists "parceiro_contratos: leitura" on public.parceiro_contratos;
create policy "parceiro_contratos: leitura" on public.parceiro_contratos for select
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.unidade_members m
      where m.user_id = auth.uid() and m.franqueado_id = parceiro_contratos.conta_id
        and m.role in ('master', 'financeiro')
    )
  );

revoke all on public.parceiro_contratos from anon, authenticated;
grant select on public.parceiro_contratos to authenticated;
grant all on public.parceiro_contratos to service_role;

-- Bucket privado do PDF assinado
insert into storage.buckets (id, name, public)
values ('contratos-assinados', 'contratos-assinados', false)
on conflict (id) do nothing;
