# P2.B — Relatório de impacto da migration de permissões (app_state)

> Data: 30/12/2026. Só leitura do banco. A migration `supabase/migrations/20261230130000_app_state_permissoes.sql` **não foi aplicada**.

## O problema (confirmado no banco)
A política `app_state: rw staff` deixa qualquer papel de equipe (master, financeiro, recepção) ler e gravar **todas** as entidades do `app_state`. Só `lancamentos` e `fornecedores` têm política restritiva por papel. Na prática a recepção, que não vê o Financeiro no menu, consegue ler e alterar por API:

| Entidade | Linhas hoje | O que é |
|---|---|---|
| `contratos` | 68 | contratos com valores |
| `contas` | 5 | contas bancárias e saldos |
| `planos` | 21 | tabela de preços |
| `planoContas`, `configVenda`, `cobrancaTemplate` | 3 / 2 / 2 | plano de contas, desconto de venda, modelo de cobrança |

Membros hoje: 3 master, 4 financeiro, **2 recepção**, 2 contabilidade, 78 clientes.

## O que a migration faz (só acrescenta, 4 políticas restritivas)
1. `contratos`, `contas`, `patrimonio`: só administrador, master e financeiro leem e gravam.
2. `planos`, `planoContas`, `configVenda`, `cobrancaTemplate`, `notificacaoPrefs`: a equipe lê, só a gestão grava.

Não apaga nada, não altera dado, não mexe nas políticas atuais. Desfazer = 4 `drop policy` (estão no cabeçalho do arquivo).

## Quem sente a mudança
- **Recepção (2 pessoas):** deixa de ver contratos e contas, que ela não usa (nenhuma tela da recepção lê essas entidades, conferido no código). Única diferença visível: no Painel da unidade parceira, o contador de contratos vira 0 para ela.
- **Master e financeiro:** nada muda.
- **Contabilidade:** já não lê nem grava `app_state`.

## Por que o app já está preparado
O app publicado nesta etapa não tenta mais gravar o que o banco vai recusar (`_podeGravar` em `store.jsx`). Sem isso, a recepção ficaria repetindo a gravação das configurações e o app acusaria erro de sincronização. Por isso a ordem é: **app primeiro (já publicado), migration depois**.

## Como conferir depois de aplicar (por papel, sem tocar em dado real)
1. Entrar como recepção: reservas, cafeteria, correspondências, CRM e clientes seguem funcionando; sem faixa de erro de sincronização.
2. Entrar como master e financeiro: contratos, contas e planos seguem iguais.
3. Consulta de política: `select policyname, permissive, cmd from pg_policies where tablename = 'app_state'` mostra as 4 novas como RESTRICTIVE.

## Decisão pendente do Diego
Aplicar a migration? Recomendo aplicar depois de a Gabriela abrir o app como recepção e master por um dia com a versão nova publicada.
