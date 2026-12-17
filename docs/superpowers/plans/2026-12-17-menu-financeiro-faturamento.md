# Menu do Financeiro + Aba Faturamento Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Etapa 1 do spec: menu lateral com o financeiro à vista em grupos, e a aba "Faturamento CafeWorking".

**Architecture:** Só front. As regras (montagem do menu, cruzamento boleto/cobrança x lançamento x e-mail x nota) ficam em módulos puros testados com `node --test`; as telas só renderizam. O reenvio usa as Edge Functions que já estão no ar (`reenviar-boleto-email`, `cobranca-acoes`).

**Tech Stack:** React 18, Vite 5, lucide-react, xlsx, Supabase REST.

**Spec:** `docs/superpowers/specs/2026-12-17-financeiro-paridade-contaone-design.md`

## Global Constraints

- As cores do CafeWorking não mudam (tokens de `src/lib/theme.js`).
- Nenhuma tela existente é removida. Permissões não mudam. Menu do cliente não muda.
- Nenhuma migration, nenhum deploy de Edge Function nesta etapa.
- Reenvio só por clique, um título por vez, com confirmação.
- Títulos, abas e botões em Title Case (conectivos minúsculos) nos textos novos.
- Nada é publicado (merge na main) antes de o Diego ver.

## Review Focus

- Boleto `registrado` cujo lançamento (`lancamento.boletoId`) está `pago` aparece **Pago** (o webhook do Inter não entrega evento).
- E-mail que falhou e depois foi reenviado com sucesso aparece **Enviado**, não Falhou.
- Falha ao consultar `notificacoes` não pode contar todo mundo como "Não receberam": a coluna diz que não foi possível consultar.
- Boleto sem linha digitável não pode casar com notificação sem linha digitável (null ≠ null).
- Emissão às 23h de Brasília do dia 30 conta no mês do dia 30, não no seguinte (UTC).

---

### Task 1: Modelo do menu lateral

**Files:**
- Create: `src/lib/menuLateral.js`
- Test: `tests/menuLateral.test.js`

**Interfaces:**
- Produces: `montarMenuLateral(navGrupos, finItens, { ehParceira }) -> [{ id, label, itens: [{ key, label, sigla, page, finTab? }] }]`
  - `navGrupos`: `[{ id, label, itens: [{ id, label }] }]` já filtrados por permissão
  - `finItens`: `FIN_GRUPOS.flatMap(g => g.itens)`
- Produces: `itemAtivo(item, pageId, finTab) -> boolean`

- [ ] **Step 1: Teste que falha** com os asserts:
  - nav com `financeiro, boletos, cobrancas, notafiscal, clientes, dash` → grupos `recebimentos` contém, nesta ordem, `faturamento, receber, contratos, central, inadimplencia, boletos, cobrancas, clientes`
  - todo id de `finItens` sem `soParceiro` aparece exatamente uma vez
  - `repasses` só aparece com `ehParceira: true`
  - nav sem `financeiro` (recepção) → mesmos grupos e itens de entrada, só ganhando `key/sigla/page`
  - nav com `financeiro` sem `boletos` (parceira) → não aparece `boletos`
  - id de `finItens` desconhecido do mapa cai em `conferencia` (tela nova nunca some)
  - `itemAtivo({page:"financeiro",finTab:"dre"}, "financeiro", "dre") === true` e `false` com `finTab` `"visao"`
- [ ] **Step 2:** `node --test tests/menuLateral.test.js` → FAIL
- [ ] **Step 3:** Implementar. Grupos e ordem conforme a seção "Menu" do spec.
- [ ] **Step 4:** rodar → PASS
- [ ] **Step 5:** Commit `feat(menu): modelo do menu lateral com o financeiro em grupos`

### Task 2: Sidebar

**Files:**
- Modify: `src/App.jsx` (bloco `<nav>` do `<aside>`, estado `finOpen`)

**Interfaces:**
- Consumes: `montarMenuLateral`, `itemAtivo`

- [ ] **Step 1:** Trocar o render do `<nav>`: sigla de 2 letras em quadrado com borda no lugar do ícone, cabeçalhos recolhíveis (`aria-expanded`), estado em `localStorage["cw_menu_grupos"]`, grupo do item ativo sempre aberto. Fechados por padrão: `conferencia`, `cadastros` e os grupos que não são do financeiro, quando há financeiro no menu. Contadores atuais (pdv, reservas, corresp, estoque, contratos a renovar) continuam; grupo fechado mostra a soma dos contadores dentro dele. Portal do cliente mantém o render atual.
- [ ] **Step 2:** `npm run lint; npm run build` → sem erro novo
- [ ] **Step 3:** Commit `feat(menu): financeiro à vista no menu lateral`

### Task 3: Regras do Faturamento

**Files:**
- Create: `src/lib/faturamento.js`
- Modify: `src/lib/recebimentosOnline.js` (`mapCobrancaDb` ganha `invoiceUrl`, `boletoUrl`)
- Modify: `src/lib/store.jsx` (`_mapApiBoleto` ganha `sacadoEmail`)
- Test: `tests/faturamento.test.js`

**Interfaces:**
- Produces:
  - `montarFaturamento({ boletos, cobrancas, lancamentos, notas, envios, hoje }) -> Titulo[]`; `envios: null` = consulta falhou
  - `Titulo = { chave, origem: "boleto"|"asaas", id, cliente, documento, valor, vencimento, emissao, forma, email: { estado, em }, pagamento: { estado: "pago"|"aberto"|"vencido", em, dias }, nota: { numero, pdfUrl } | null, pdfUrl, lancamentoId, contratoId }`
  - `email.estado ∈ "confirmou"|"abriu"|"enviado"|"falhou"|"sem_registro"|"indisponivel"`
  - `filtrar(titulos, { ano, mes, base: "vencimento"|"emissao", situacao, busca }) -> Titulo[]`; `situacao ∈ "todas"|"recebido"|"aberto"|"vencido"|"nao_receberam"`
  - `resumir(titulos) -> { faturado, recebido, aberto, vencido, naoReceberam: { qtd, clientes } }`
  - `contratosSemFaturamento(contratos, titulos, lancamentos, { ano, mes }) -> Contrato[]`

- [ ] **Step 1: Testes que falham**, um por regra:
  - boletos `cancelado`/`erro` e cobranças `cancelado`/`estornado` ficam fora
  - boleto `registrado` + lançamento `{boletoId, status:"pago"}` → `pagamento.estado === "pago"`
  - envios `[{status:"erro"},{status:"enviado"}]` na mesma linha → `"enviado"`; só erro → `"falhou"`; com `opened_at` → `"abriu"`; com `confirmed_at` → `"confirmou"`
  - `envios: null` → `"indisponivel"` e `resumir(...).naoReceberam.qtd === 0`
  - boleto `linhaDigitavel: null` + envio `linha: null` → `"sem_registro"`
  - cobrança Asaas casa por `invoiceUrl`
  - `naoReceberam` conta só `falhou|sem_registro` e só título não pago
  - `filtrar` base `emissao`: `emissao` `"2026-12-01T02:00:00Z"` cai em novembro
  - nota casa por `boletoId` e por `cobrancaId`; nota `cancelada` não casa
  - contrato ativo com vigência no mês e sem título (por `contratoId`, documento ou nome) entra; com título, encerrado ou fora da vigência não entra
- [ ] **Step 2:** `node --test tests/faturamento.test.js` → FAIL
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit `feat(faturamento): regras da aba Faturamento CafeWorking`

### Task 4: Tela

**Files:**
- Create: `src/pages/Faturamento.jsx`
- Modify: `src/pages/Financeiro.jsx` (`FIN_GRUPOS` + render de `tab === "faturamento"`)
- Modify: `src/lib/supabaseDb.js` (`fetchEnviosFaturamentoDb(unidadeId) -> Envio[] | null`)

**Interfaces:**
- Consumes: tudo da Task 3; `boletosApi.reenviarEmail(id, email)`, `asaasApi.reenviarCobranca(id, email)`
- `Envio = { status, erro, sent_at, opened_at, confirmed_at, linha, fatura }`, de `notificacoes` com `linha:dados->>linhaDigitavel,fatura:dados->>invoiceUrl`, paginado, eventos `boleto_nova,cobranca_nova`; `null` em qualquer falha

- [ ] **Step 1:** Implementar a tela do spec: filtros, 5 cartões clicáveis, tabela (rolagem horizontal no celular), aviso de contratos sem faturamento, ações (reenviar com confirmação mostrando o e-mail de destino, PDF, WhatsApp, nota), Exportar Excel do que está filtrado.
- [ ] **Step 2:** `npm run lint; npm test; npm run build` → verde
- [ ] **Step 3:** Ver no navegador em modo demo: menu, filtros, cartões, estado vazio, largura de celular, console sem erro.
- [ ] **Step 4:** Commit `feat(faturamento): aba Faturamento CafeWorking`
