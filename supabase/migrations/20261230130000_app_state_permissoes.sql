-- P2.B — Permissões validadas no banco (app_state).
--
-- NAO APLICADA. Só entra no ar com a aprovação do Diego, depois de ele ver o
-- relatório de impacto (docs/superpowers/plans/2026-12-30-p2-permissoes-impacto.md).
--
-- Hoje a política "app_state: rw staff" deixa QUALQUER papel de equipe (inclusive
-- a recepção) ler e gravar tudo no app_state. O menu esconde as telas, mas quem
-- chama a API direto lê e altera contratos e saldos. Só `lancamentos` e
-- `fornecedores` já têm política restritiva por papel.
--
-- Esta migration só ACRESCENTA políticas RESTRITIVAS (somam-se, com E, à
-- política permissiva existente). Não apaga, não altera dado e não mexe nas
-- políticas atuais. Fonte da matriz: src/lib/permissoes.js (ENTIDADES), testada.
--
-- 1) Dinheiro e contratos: só administrador da plataforma, master e financeiro
--    leem e gravam (contratos, contas bancárias, patrimônio, extrato bancário importado).
-- 2) Configuração (planos, plano de contas, desconto de venda, modelo de
--    cobrança, preferências de notificação): toda a equipe lê, só a gestão grava.
--
-- O app já deixou de tentar gravar o que o banco recusa (store.jsx → _podeGravar),
-- então a recepção não fica repetindo gravação nem acusando erro.
--
-- DESFAZER (cada política é independente):
--   drop policy "app_state: dados da gestao" on public.app_state;
--   drop policy "app_state: configuracao so gestao insert" on public.app_state;
--   drop policy "app_state: configuracao so gestao update" on public.app_state;
--   drop policy "app_state: configuracao so gestao delete" on public.app_state;

create policy "app_state: dados da gestao" on public.app_state
  as restrictive for all
  using (
    entity not in ('contratos', 'contas', 'patrimonio', 'extratoBancario')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  )
  with check (
    entity not in ('contratos', 'contas', 'patrimonio', 'extratoBancario')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  );

create policy "app_state: configuracao so gestao insert" on public.app_state
  as restrictive for insert
  with check (
    entity not in ('planos', 'planoContas', 'configVenda', 'cobrancaTemplate', 'notificacaoPrefs', 'metasComerciais', 'funcionamento')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  );

create policy "app_state: configuracao so gestao update" on public.app_state
  as restrictive for update
  using (
    entity not in ('planos', 'planoContas', 'configVenda', 'cobrancaTemplate', 'notificacaoPrefs', 'metasComerciais', 'funcionamento')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  )
  with check (
    entity not in ('planos', 'planoContas', 'configVenda', 'cobrancaTemplate', 'notificacaoPrefs', 'metasComerciais', 'funcionamento')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  );

create policy "app_state: configuracao so gestao delete" on public.app_state
  as restrictive for delete
  using (
    entity not in ('planos', 'planoContas', 'configVenda', 'cobrancaTemplate', 'notificacaoPrefs', 'metasComerciais', 'funcionamento')
    or is_platform_admin() or is_unidade_financeiro(unidade_id)
  );
