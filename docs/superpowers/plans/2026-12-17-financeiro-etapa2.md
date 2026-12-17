# Financeiro, etapa 2 (dia a dia) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execução nativa, nesta sessão.

**Goal:** Contas a Pagar/Receber, Fluxo de Caixa, Inadimplência, Transferências, Fornecedores e PDF da nota com as funções do dia a dia do ContaOne, e a recepção fora dos lançamentos do financeiro.

**Architecture:** Regras em módulos puros em `src/lib/` com teste em `node --test`; telas novas em `src/pages/financeiro/`; `Financeiro.jsx` só ganha as ligações. Dados continuam em `app_state`.

**Spec:** `docs/superpowers/specs/2026-12-17-financeiro-paridade-contaone-design.md` (etapa 2)

## Global Constraints

- Cores do app não mudam; nada que o app tem a mais é removido; títulos com Cada Palavra Maiúscula.
- Nada é publicado, aplicado no banco ou enviado a cliente antes de o Diego ver e autorizar.
- Sem deploy de Edge Function nesta etapa.
- Ordem na publicação: front primeiro (o complemento de reserva passa a ter `origem`), migration depois.

## Review Focus

- Transferência não pode contar como receita nem despesa em nenhum total, mas conta no saldo de cada conta.
- Apagar ou restaurar uma ponta da transferência leva a outra junto: nunca sobra meia.
- Lançamento antigo sem `dataVencimento`/`dataPagamento` continua aparecendo onde aparecia.
- Recepção continua vendendo no PDV e reservando depois da migration.
- Baixa atualizada (juros/multa) não pode contar o principal duas vezes.

## Tasks

### Task 1: Acesso da recepção (feito, commit ed0b6a2)
- [x] Migration `20261217120000_lancamentos_so_financeiro.sql`, testada em Postgres local (37 cenários).

### Task 2: Transferências
**Files:** `src/lib/transferencias.js`, `tests/transferencias.test.js`, `src/pages/financeiro/Transferencias.jsx`, `store.jsx`, `Financeiro.jsx`, `menuLateral.js`, `Dashboard.jsx`
**Interfaces:** `montarTransferencia(dados) -> {ok, erro?, pernas}`; `ehTransferencia(l)`; `semTransferencias(lista)`; `idsDoPar(lista, id) -> Set`; `agruparTransferencias(lista)`
- [ ] Testes: par saída/entrada com mesmo `transferenciaId`, validações (mesma conta, valor, data), `idsDoPar`
- [ ] Implementar lib, tela, lixeira/restauração em par, exclusão dos totais; verde; commit

### Task 3: Fornecedores
**Files:** `src/lib/fornecedores.js`, `tests/fornecedores.test.js`, `src/pages/financeiro/Fornecedores.jsx`, `store.jsx`, `Financeiro.jsx`, `menuLateral.js`, migration
**Interfaces:** entidade `fornecedores` em `app_state`; `lancamento.fornecedorId`; `filtrarFornecedores(lista, busca)`; `store.fornecedoresDe(unidadeId)`
- [ ] Cadastro (PJ/PF, documento, contato, banco, Pix), policy restritiva só financeiro, campo nos formulários de saída; verde; commit

### Task 4: Contas a Pagar e a Receber
**Files:** `src/lib/contasPR.js`, `tests/contasPR.test.js`, `src/pages/financeiro/ContasPR.jsx`, `store.jsx`, `Financeiro.jsx`
**Interfaces:** `linhasDeContas(lancs, filtros, hoje)`; `resumoContas(linhas)`; `parcelasDaConta(base, meses) -> Lancamento[]`; `store.darBaixaLancamento(id, {dataPagamento, contaId})`
- [ ] Testes: vencida/a vencer/sem data, filtro por mês de vencimento e de competência, vencimento digitado respeitado, só a 1ª parcela paga
- [ ] Tela: cartões, filtros, seleção com soma, baixa com data e conta, Excel, imprimir; verde; commit

### Task 5: Fluxo de Caixa projetado
**Files:** `src/lib/fluxoProjetado.js`, `tests/fluxoProjetado.test.js`, `Financeiro.jsx` (`Extrato`)
**Interfaces:** `projetarFluxo(lancs, {de, ate, idsContas, saldoBase, hoje}) -> {linhas, saldoFim, emAtraso}`
- [ ] Alternância Realizado/Projetado; filtros de categoria, cliente/fornecedor e faixa de valor; verde; commit

### Task 6: Inadimplência com multa e juros
**Files:** `src/lib/encargos.js`, `tests/encargos.test.js`, `Financeiro.jsx` (`Inadimplencia`)
**Interfaces:** `calcularEncargos({valor, venc, hoje, multaPct, jurosMesPct}) -> {dias, multa, juros, total}`
- [ ] Testes: fim de semana rola para segunda, pro rata por dia, zero antes de vencer
- [ ] Valor atualizado por título, baixa atualizada (principal + lançamento de receita financeira), Excel; verde; commit

### Task 7: PDF da nota
**Files:** `src/lib/espelhoNota.js`, `tests/espelhoNota.test.js`, `NotaFiscal.jsx`
**Interfaces:** `chaveDaNota(nota) -> string|null`; `linkPortal(chave)`; `htmlEspelho(nota, unidadeNome)`
- [ ] Espelho imprimível (Salvar como PDF) + link da oficial no Portal Nacional; nada de `.txt`; verde; commit

### Task 8: Ver funcionando
- [ ] `npm run lint; npm test; npm run build`
- [ ] Modo demo no navegador, cada tela; perfil recepção; prints para o Diego
- [ ] Revisão do diff inteiro contra o Review Focus
