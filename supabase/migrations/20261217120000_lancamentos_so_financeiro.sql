-- Lançamentos do Financeiro deixam de ser lidos e alterados pela recepção.
--
-- Até aqui a única policy de app_state era "rw staff": qualquer membro da equipe
-- da unidade lia, alterava e apagava todos os lançamentos. A recepção precisa
-- continuar CRIANDO o que nasce na operação (reserva, cafeteria, loja, compra de
-- estoque) e nada além disso.
--
-- Policies RESTRITIVAS: somam um AND à policy atual, que fica como está. As
-- outras entidades não mudam. Edge Functions usam service_role e não passam aqui.
--
-- Para desfazer: drop das cinco policies e da função.

create or replace function public.lancamento_da_operacao(p_doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_doc ->> 'origem', '') in (
    'reserva', 'reserva-complemento',
    'cafeteria', 'cafeteria-cmv',
    'loja', 'loja-cmv',
    'compra-estoque'
  )
  -- Complemento de reserva gravado por uma aba aberta antes desta versão (sem origem).
  or (
    p_doc ->> 'origem' is null
    and coalesce(p_doc ->> 'tipo', '') = 'entrada'
    and coalesce(p_doc ->> 'status', '') = 'previsto'
    and coalesce(p_doc ->> 'descricao', '') like 'Complemento · %'
  );
$$;

drop policy if exists "app_state: lancamentos select" on public.app_state;
create policy "app_state: lancamentos select" on public.app_state
  as restrictive for select
  using (
    entity <> 'lancamentos'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or public.lancamento_da_operacao(doc)
  );

drop policy if exists "app_state: lancamentos insert" on public.app_state;
create policy "app_state: lancamentos insert" on public.app_state
  as restrictive for insert
  with check (
    entity <> 'lancamentos'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or public.lancamento_da_operacao(doc)
  );

-- Alterar: a reserva ainda prevista (vincular a cobrança) e o que a própria
-- operação acabou de gravar (o app reenvia a gravação quando a rede falha).
drop policy if exists "app_state: lancamentos update" on public.app_state;
create policy "app_state: lancamentos update" on public.app_state
  as restrictive for update
  using (
    entity <> 'lancamentos'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or (
      public.lancamento_da_operacao(doc)
      and (
        (doc ->> 'origem' = 'reserva' and doc ->> 'status' = 'previsto')
        or updated_at > now() - interval '1 hour'
      )
    )
  )
  with check (
    entity <> 'lancamentos'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
    or public.lancamento_da_operacao(doc)
  );

drop policy if exists "app_state: lancamentos delete" on public.app_state;
create policy "app_state: lancamentos delete" on public.app_state
  as restrictive for delete
  using (
    entity <> 'lancamentos'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
  );

-- Fornecedores (nome, dados bancários, Pix) são só do financeiro.
drop policy if exists "app_state: fornecedores financeiro" on public.app_state;
create policy "app_state: fornecedores financeiro" on public.app_state
  as restrictive for all
  using (
    entity <> 'fornecedores'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
  )
  with check (
    entity <> 'fornecedores'
    or public.is_platform_admin()
    or public.is_unidade_financeiro(unidade_id)
  );
