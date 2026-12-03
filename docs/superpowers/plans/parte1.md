# Venda pelo site — fatia 1: contratar endereço fiscal pelo site — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O botão "Quero este plano" dos cards de endereço fiscal em cafeworking.com.br abre o checkout em tela única, cobra no Asaas (mensal no cartão ou anual −10% no PIX, boleto ou cartão à vista) e ativa o cliente no app.

**Architecture:** Backend no Supabase do app (`C:\dev\appcafe\supabase`, branch `venda-pelo-site`, fase 1 já commitada): ajustes de preço anual, cadastro sem senha com link de criar senha por e-mail, token de status público. Site estático (`C:\dev\cafeworking`): template único de card (`assets/js/cards-plano.js`) usado pelo build (`scripts/vitrine.js`, grava no HTML) e pelo navegador (`assets/js/vitrine.js`, confere ao vivo); páginas `contratar.html` e `pagamento.html`. App React (`C:\dev\appcafe\src`): campos novos do plano, desconto anual e tela de criar senha.

**Tech Stack:** Supabase Edge Functions (Deno 2, TypeScript), Postgres 17, Asaas API v3, Resend, React 18 + Vite (app), HTML/CSS/JS sem framework + Node 22 (site), Netlify, Cloudflare Turnstile.

**Spec:** `docs/superpowers/specs/2026-09-14-venda-pelo-site-vitrine-checkout-design.md`

## Global Constraints

- Projeto Supabase: `lmgbysfrbtgqzbtouzft`. Nunca misturar com ContaOne.
- Nada em produção (db push, deploy de function, push em `main`) sem autorização explícita do Diego. Só a Task 12 toca produção.
- Mensal: só `CREDIT_CARD`, assinatura `MONTHLY`. Anual: `PIX`, `BOLETO` ou `CREDIT_CARD`, assinatura `YEARLY`, valor `round(preco × 12 × (1 − desconto/100), 2)`. Desconto padrão 10, válido de 0 a 50.
- O servidor sempre recalcula valor e forma; o front é só informativo.
- Plano do app guarda os campos novos no doc do `app_state` (entity `planos`): `categoria`, `venderNoSite`, `sobConsulta`, `destaque`, `beneficios` (array de strings), `prazoMinimoMeses`, `ordem`.
- Desconto anual: doc global `app_state` entity `configVenda`, item `geral`, `{ "descontoAnualPct": 10 }`.
- Função SECURITY DEFINER nova: `revoke ... from public, anon, authenticated` + checagem de papel no corpo.
- Textos em português do Brasil, frases curtas, sem ponto de exclamação.
- Chave pública do site (anon): `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxtZ2J5c2ZyYnRncXpidG91emZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1MDM4MDIsImV4cCI6MjA5NjA3OTgwMn0.Zk6t4ROA45jNhP2Zo8YK3Mb9PDUhBP3mjS9YAbMegMM` (role anon, conferida em 14/09).
- Turnstile de teste até o go-live: site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA` (sempre passam).
- Editar arquivos com acento só por ferramenta de edição ou Python com `encoding='utf-8'` — nunca `Get-Content/Set-Content`.

## Mapa de arquivos

**appcafe (branch `venda-pelo-site`)**
- Modify `supabase/functions/_shared/venda.ts` — preço anual, forma por periodicidade, status público, ciclo da assinatura
- Modify `supabase/functions/_shared/venda_test.ts`
- Create `supabase/functions/_shared/catalogo.ts` + `catalogo_test.ts` — plano público (campos da vitrine)
- Modify `supabase/functions/planos-publicos/index.ts`
- Modify `supabase/migrations/20260914120000_venda_site.sql` — `status_token`, `senha_definida`
- Modify `supabase/tests/dryrun_venda_site.py`
- Create `supabase/functions/status-pagamento/index.ts`
- Modify `supabase/functions/iniciar-assinatura/index.ts` — periodicidade, sem senha, token
- Modify `supabase/functions/_shared/notify/types.ts`, `templates.ts` + Create `templates_test.ts` — e-mail `assinatura_ativa`
- Modify `supabase/functions/asaas-webhook/index.ts` — boas-vindas com link de senha
- Modify `src/lib/supabaseAuth.js`, `src/App.jsx` + Create `src/pages/DefinirSenha.jsx`
- Modify `src/pages/Planos.jsx`, `src/lib/store.jsx`

**cafeworking (branch novo `venda-endereco-fiscal`, a partir de `main`)**
- Create `assets/js/loja-config.js`, `assets/js/cards-plano.js`, `scripts/cards-plano.test.js`
- Create `scripts/vitrine.js`, `scripts/vitrine.test.js`, `netlify.toml`, `netlify/functions/republicar-vitrine.mjs`
- Create `assets/js/vitrine.js`
- Create `scripts/conteudo/contratar.html`, `assets/js/contratar.js`, `scripts/conteudo/pagamento.html`, `assets/js/pagamento.js`
- Modify `endereco-fiscal.html`, `assets/css/style.css`, `scripts/seo.js`, `package.json`

---

### Task 1: Regras puras de preço anual, forma de pagamento e status público

**Files:**
- Modify: `C:\dev\appcafe\supabase\functions\_shared\venda.ts`
- Test: `C:\dev\appcafe\supabase\functions\_shared\venda_test.ts`

**Interfaces:**
- Produces: `DESCONTO_ANUAL_PADRAO: number`, `descontoAnualValido(pct: unknown): number`, `precoAnual(precoMensal: number, descontoPct: number): number`, `economiaAnual(precoMensal: number, descontoPct: number): number`, `billingTypePara(periodicidade: unknown, forma: unknown): string | null`, `statusPublicoDoCadastro(status: unknown): "aguardando" | "confirmado" | "cancelado"`, `payloadAssinaturaAsaas({..., ciclo?: "MONTHLY" | "YEARLY"})`

- [ ] **Step 1: Escrever os testes que falham** — acrescentar ao fim de `venda_test.ts` e incluir os nomes novos no `import` do topo (`billingTypePara, economiaAnual, precoAnual, statusPublicoDoCadastro`):

```ts
Deno.test("preço anual com desconto, ao centavo", () => {
  assertEquals(precoAnual(149, 10), 1609.2);
  assertEquals(precoAnual(119, 10), 1285.2);
  assertEquals(precoAnual(299, 10), 3229.2);
  assertEquals(economiaAnual(149, 10), 178.8);
  assertEquals(precoAnual(100, 0), 1200);
  assertEquals(precoAnual(100, 99), 1080, "desconto fora de 0–50 cai no padrão de 10%");
  assertThrows(() => precoAnual(0, 10));
});

Deno.test("forma de pagamento por periodicidade", () => {
  assertEquals(billingTypePara("mensal", "PIX"), "CREDIT_CARD");
  assertEquals(billingTypePara("mensal", undefined), "CREDIT_CARD");
  assertEquals(billingTypePara("anual", "PIX"), "PIX");
  assertEquals(billingTypePara("anual", "BOLETO"), "BOLETO");
  assertEquals(billingTypePara("anual", "CREDIT_CARD"), "CREDIT_CARD");
  assertEquals(billingTypePara("anual", "UNDEFINED"), null);
  assertEquals(billingTypePara("semanal", "PIX"), null);
});

Deno.test("status público do cadastro não vaza estado interno", () => {
  assertEquals(statusPublicoDoCadastro("aguardando"), "aguardando");
  assertEquals(statusPublicoDoCadastro("ativando"), "aguardando");
  assertEquals(statusPublicoDoCadastro("ativo"), "confirmado");
  assertEquals(statusPublicoDoCadastro("cancelado"), "cancelado");
  assertEquals(statusPublicoDoCadastro(undefined), "aguardando");
});

Deno.test("assinatura anual usa ciclo YEARLY", () => {
  const p = payloadAssinaturaAsaas({
    customer: "c", valor: 1609.2, descricao: "x", nextDueDate: "2026-09-14",
    externalReference: "assinatura:1", billingType: "PIX", ciclo: "YEARLY",
  });
  assertEquals(p.cycle, "YEARLY");
  assertEquals(p.billingType, "PIX");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd C:\dev\appcafe && deno test supabase/functions/_shared/venda_test.ts`
Expected: FAIL (`precoAnual` não exportado)

- [ ] **Step 3: Implementar** — em `venda.ts`, trocar `payloadAssinaturaAsaas` inteira por:

```ts
export function payloadAssinaturaAsaas(p: {
  customer: string; valor: number; descricao: string; nextDueDate: string; externalReference: string;
  billingType?: string; ciclo?: "MONTHLY" | "YEARLY";
}) {
  const billingType = ["BOLETO", "PIX", "CREDIT_CARD", "UNDEFINED"].includes(p.billingType || "") ? p.billingType : "UNDEFINED";
  return {
    customer: p.customer,
    billingType,
    value: p.valor,
    nextDueDate: p.nextDueDate,
    cycle: p.ciclo === "YEARLY" ? "YEARLY" : "MONTHLY",
    description: p.descricao,
    externalReference: p.externalReference,
  };
}
```

e acrescentar ao fim do arquivo:

```ts
// ---------------------------------------------------------------------------
// Periodicidade e desconto do anual (regra do Diego, 14/09/2026)
// ---------------------------------------------------------------------------

export const DESCONTO_ANUAL_PADRAO = 10;

/** Desconto entre 0 e 50; qualquer outro valor cai no padrão. */
export function descontoAnualValido(pct: unknown): number {
  const n = Number(pct);
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n : DESCONTO_ANUAL_PADRAO;
}

/** 12 mensalidades menos o desconto, ao centavo. */
export function precoAnual(precoMensal: number, descontoPct: number): number {
  const p = Number(precoMensal);
  if (!(p > 0)) throw new Error("VALOR_INVALIDO");
  return Math.round(p * 12 * (1 - descontoAnualValido(descontoPct) / 100) * 100) / 100;
}

export function economiaAnual(precoMensal: number, descontoPct: number): number {
  return Math.round((Number(precoMensal) * 12 - precoAnual(precoMensal, descontoPct)) * 100) / 100;
}

/** Mensal só cartão; anual PIX, boleto ou cartão à vista. null = combinação proibida. */
export function billingTypePara(periodicidade: unknown, forma: unknown): string | null {
  if (periodicidade === "mensal") return "CREDIT_CARD";
  if (periodicidade === "anual") {
    return ["PIX", "BOLETO", "CREDIT_CARD"].includes(String(forma)) ? String(forma) : null;
  }
  return null;
}

/** O que a página de pagamento pode saber: nada além de aguardando/confirmado/cancelado. */
export function statusPublicoDoCadastro(status: unknown): "aguardando" | "confirmado" | "cancelado" {
  if (status === "ativo") return "confirmado";
  if (status === "cancelado") return "cancelado";
  return "aguardando";
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `deno test supabase/functions/_shared/venda_test.ts`
Expected: `17 passed | 0 failed`

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/venda.ts supabase/functions/_shared/venda_test.ts
git commit -m "feat(venda-site): preco anual com desconto, forma por periodicidade e status publico"
```

---

### Task 2: Token de status e senha pendente no cadastro + função `status-pagamento`

**Files:**
- Modify: `C:\dev\appcafe\supabase\migrations\20260914120000_venda_site.sql` (seção 4, bloco `alter table public.pending_signups`)
- Modify: `C:\dev\appcafe\supabase\tests\dryrun_venda_site.py`
- Create: `C:\dev\appcafe\supabase\functions\status-pagamento\index.ts`

**Interfaces:**
- Consumes: `statusPublicoDoCadastro` (Task 1)
- Produces: colunas `pending_signups.status_token uuid` (único) e `pending_signups.senha_definida boolean`; endpoint `GET /functions/v1/status-pagamento?t=<uuid>` → `{ status: "aguardando" | "confirmado" | "cancelado" }`

- [ ] **Step 1: Escrever o teste que falha** — em `dryrun_venda_site.py`, no dicionário `ESPERADO` acrescentar:

```python
    "pending_status_token_unico": True,
    "pending_senha_definida_padrao": True,
```

e no SQL de testes, dentro do `jsonb_build_object` da seção "4) permissões e índice", acrescentar antes de `'indice_unico_cobranca'`:

```sql
    'pending_status_token_unico', to_regclass('public.pending_signups_status_token_uk') is not null,
    'pending_senha_definida_padrao', (select column_default = 'true' from information_schema.columns where table_schema = 'public' and table_name = 'pending_signups' and column_name = 'senha_definida'),
```

- [ ] **Step 2: Rodar e ver falhar** (roda no banco real em transação desfeita — já autorizado pelo Diego para este teste)

Run: `cd C:\dev\appcafe && python supabase/tests/dryrun_venda_site.py`
Expected: `ERR pending_status_token_unico` e `ERR pending_senha_definida_padrao`, `2 FALHA(S)`

- [ ] **Step 3: Implementar a migration** — no bloco `alter table public.pending_signups` da seção 4, acrescentar as duas colunas e o índice logo depois do `create index ... pending_signups_sub_idx`:

```sql
alter table public.pending_signups
  add column if not exists status_token   uuid default gen_random_uuid(),
  add column if not exists senha_definida boolean not null default true;
-- status_token: a página de pagamento acompanha a compra sem expor id nem dado pessoal.
-- senha_definida=false: compra pelo site, sem senha; o webhook manda o link para criar.
create unique index if not exists pending_signups_status_token_uk on public.pending_signups (status_token);
```

- [ ] **Step 4: Rodar o teste de novo**

Run: `python supabase/tests/dryrun_venda_site.py`
Expected: `TUDO OK`

- [ ] **Step 5: Criar a função** `supabase/functions/status-pagamento/index.ts`:

```ts
// ============================================================================
// Edge Function: status-pagamento  (a página de pagamento acompanha a compra)
//
// GET /functions/v1/status-pagamento?t=<status_token>   (deploy --no-verify-jwt)
// → { status: "aguardando" | "confirmado" | "cancelado" }
//
// O token é um uuid aleatório devolvido só para quem fez a compra. Nenhum dado
// pessoal sai daqui.
// ============================================================================

import { handleOptions, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { statusPublicoDoCadastro } from "../_shared/venda.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const pre = handleOptions(req);
  if (pre) return pre;

  try {
    const token = new URL(req.url).searchParams.get("t") || "";
    if (!UUID.test(token)) return json({ error: "Token inválido." }, 400, req);

    const { data, error } = await adminClient()
      .from("pending_signups").select("status").eq("status_token", token).maybeSingle();
    if (error) return json({ error: error.message }, 500, req);
    if (!data) return json({ error: "Compra não encontrada." }, 404, req);

    return json({ status: statusPublicoDoCadastro(data.status) }, 200, req);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? "Erro interno" }, 500, req);
  }
});
```

- [ ] **Step 6: Checar tipos**

Run: `cd supabase/functions && deno check status-pagamento/index.ts`
Expected: sem erros

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260914120000_venda_site.sql supabase/tests/dryrun_venda_site.py supabase/functions/status-pagamento/index.ts
git commit -m "feat(venda-site): token de status publico e senha pendente no cadastro"
```

---

### Task 3: Catálogo público com campos da vitrine e preço anual

**Files:**
- Create: `C:\dev\appcafe\supabase\functions\_shared\catalogo.ts`
- Test: `C:\dev\appcafe\supabase\functions\_shared\catalogo_test.ts`
- Modify: `C:\dev\appcafe\supabase\functions\planos-publicos\index.ts`

**Interfaces:**
- Consumes: `categoriaValida`, `precoAnual`, `descontoAnualValido` (venda.ts)
- Produces: `planoPublico(doc, unidadeId: string, descontoPct: number): PlanoPublico`, `visivelNoSite(p: PlanoPublico): boolean`, `ordenarPlanos(a, b): number`. Formato devolvido por `planos-publicos` e consumido pelo site:

```ts
interface PlanoPublico {
  id: string; unidade_id: string; nome: string;
  preco: number | null;          // null quando sob consulta
  precoAnual: number | null;     // só planos mensais com preço
  descontoAnualPct: number;
  recorrencia: "mensal" | "avulso"; emiteNF: boolean; descricao: string;
  categoria: "endereco_fiscal" | "coworking" | "sala_privativa" | "sala_hora" | null;
  prazoMinimoMeses: number; capacidade: number | null; direitos: Record<string, unknown>;
  venderNoSite: boolean; sobConsulta: boolean; destaque: string | null; beneficios: string[]; ordem: number;
}
```

- [ ] **Step 1: Escrever os testes que falham** — `catalogo_test.ts`:

```ts
import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import { ordenarPlanos, planoPublico, visivelNoSite } from "./catalogo.ts";

const base = {
  id: "pl_1", nome: "Fiscal Pro", preco: 149, recorrencia: "mensal", emiteNF: true, ativo: true,
  categoria: "endereco_fiscal", venderNoSite: true, prazoMinimoMeses: 6, destaque: " Mais procurado ",
  beneficios: ["Digitalização inclusa", " ", "Notificação por WhatsApp"], ordem: 2,
  direitos: { horasReuniao: 2 },
};

Deno.test("plano mensal com preço ganha preço anual do desconto da unidade", () => {
  const p = planoPublico(base, "un_lux", 10);
  assertEquals(p.preco, 149);
  assertEquals(p.precoAnual, 1609.2);
  assertEquals(p.descontoAnualPct, 10);
  assertEquals(p.destaque, "Mais procurado");
  assertEquals(p.beneficios, ["Digitalização inclusa", "Notificação por WhatsApp"]);
  assertEquals(p.unidade_id, "un_lux");
  assert(visivelNoSite(p));
});

Deno.test("sob consulta não expõe preço e continua visível no site", () => {
  const p = planoPublico({ ...base, sobConsulta: true, preco: 0 }, "un_lux", 10);
  assertEquals(p.preco, null);
  assertEquals(p.precoAnual, null);
  assert(p.sobConsulta);
  assert(visivelNoSite(p));
});

Deno.test("fica fora do site sem publicar, sem categoria ou sem preço", () => {
  assertFalse(visivelNoSite(planoPublico({ ...base, venderNoSite: false }, "u", 10)));
  assertFalse(visivelNoSite(planoPublico({ ...base, categoria: "qualquer" }, "u", 10)));
  assertFalse(visivelNoSite(planoPublico({ ...base, preco: 0 }, "u", 10)));
});

Deno.test("avulso não tem preço anual", () => {
  assertEquals(planoPublico({ ...base, recorrencia: "avulso" }, "u", 10).precoAnual, null);
});

Deno.test("ordem manda; empate vai por preço, sob consulta por último", () => {
  const a = planoPublico({ ...base, id: "a", ordem: 1, preco: 299 }, "u", 10);
  const b = planoPublico({ ...base, id: "b", ordem: 2, preco: 119 }, "u", 10);
  const c = planoPublico({ ...base, id: "c", ordem: 999, preco: 0, sobConsulta: true }, "u", 10);
  const d = planoPublico({ ...base, id: "d", ordem: 999, preco: 50 }, "u", 10);
  assertEquals([c, d, b, a].sort(ordenarPlanos).map((p) => p.id), ["a", "b", "d", "c"]);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `deno test supabase/functions/_shared/catalogo_test.ts`
Expected: FAIL (módulo `./catalogo.ts` não existe)

- [ ] **Step 3: Implementar** `catalogo.ts`:

```ts
// ============================================================================
// Catálogo público — o que o site e o autocadastro podem saber de um plano.
// Os planos vivem no app_state (entity 'planos'), cadastrados na tela Planos.
// ============================================================================

import { categoriaValida, descontoAnualValido, precoAnual } from "./venda.ts";

export interface PlanoPublico {
  id: string; unidade_id: string; nome: string;
  preco: number | null; precoAnual: number | null; descontoAnualPct: number;
  recorrencia: "mensal" | "avulso"; emiteNF: boolean; descricao: string;
  categoria: string | null; prazoMinimoMeses: number; capacidade: number | null;
  direitos: Record<string, unknown>; venderNoSite: boolean; sobConsulta: boolean;
  destaque: string | null; beneficios: string[]; ordem: number;
}

// deno-lint-ignore no-explicit-any
export function planoPublico(p: any, unidadeId: string, descontoPct: number): PlanoPublico {
  const sobConsulta = p.sobConsulta === true;
  const preco = Number(p.preco || 0);
  const recorrencia = p.recorrencia === "avulso" ? "avulso" : "mensal";
  const desconto = descontoAnualValido(descontoPct);
  return {
    id: String(p.id),
    unidade_id: unidadeId,
    nome: String(p.nome || ""),
    preco: sobConsulta ? null : preco,
    precoAnual: !sobConsulta && preco > 0 && recorrencia === "mensal" ? precoAnual(preco, desconto) : null,
    descontoAnualPct: desconto,
    recorrencia,
    emiteNF: !!p.emiteNF,
    descricao: String(p.descricao || ""),
    categoria: categoriaValida(p.categoria) ? p.categoria : null,
    prazoMinimoMeses: Math.max(0, Math.floor(Number(p.prazoMinimoMeses || 0))),
    capacidade: Number(p.capacidade) > 0 ? Number(p.capacidade) : null,
    direitos: p.direitos || {},
    venderNoSite: p.venderNoSite === true,
    sobConsulta,
    destaque: String(p.destaque || "").trim() || null,
    beneficios: Array.isArray(p.beneficios)
      ? p.beneficios.map((b: unknown) => String(b).trim()).filter(Boolean).slice(0, 12)
      : [],
    ordem: Number.isFinite(Number(p.ordem)) && p.ordem !== null && p.ordem !== "" ? Number(p.ordem) : 999,
  };
}

export function visivelNoSite(p: PlanoPublico): boolean {
  return p.venderNoSite && !!p.categoria && (p.sobConsulta || (p.preco ?? 0) > 0);
}

export function ordenarPlanos(a: PlanoPublico, b: PlanoPublico): number {
  if (a.ordem !== b.ordem) return a.ordem - b.ordem;
  const pa = a.preco ?? Number.POSITIVE_INFINITY;
  const pb = b.preco ?? Number.POSITIVE_INFINITY;
  return pa - pb;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `deno test supabase/functions/_shared/catalogo_test.ts`
Expected: `5 passed | 0 failed`

- [ ] **Step 5: Ligar em `planos-publicos`** — substituir o arquivo inteiro por:

```ts
// ============================================================================
// Edge Function: planos-publicos  (catálogo público: autocadastro e site)
//
// GET/POST /functions/v1/planos-publicos   (deploy --no-verify-jwt)
//   ?unidade_id=...   planos ativos de uma unidade (autocadastro do app)
//   (sem unidade_id)  todas as unidades — só com site=1
//   &site=1           só o publicado no site, com categoria e preço (ou sob consulta)
//   &categoria=...    filtra por categoria
// Resposta: { planos: PlanoPublico[], unidades?: {id,nome,cidade}[] }
// ============================================================================

import { handleOptions, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { categoriaValida, DESCONTO_ANUAL_PADRAO, descontoAnualValido } from "../_shared/venda.ts";
import { ordenarPlanos, planoPublico, visivelNoSite } from "../_shared/catalogo.ts";

Deno.serve(async (req) => {
  const pre = handleOptions(req);
  if (pre) return pre;

  try {
    const url = new URL(req.url);
    let unidadeId = url.searchParams.get("unidade_id") || "";
    let soSite = url.searchParams.get("site") === "1";
    let categoria = url.searchParams.get("categoria") || "";
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      unidadeId = unidadeId || body?.unidade_id || "";
      soSite = soSite || body?.site === true || body?.site === "1";
      categoria = categoria || body?.categoria || "";
    }
    if (categoria && !categoriaValida(categoria)) return json({ error: "Categoria inválida." }, 400, req);
    if (!unidadeId && !soSite) return json({ error: "unidade_id é obrigatório." }, 400, req);

    const admin = adminClient();
    let consulta = admin.from("app_state").select("unidade_id, entity, doc").in("entity", ["planos", "configVenda"]);
    if (unidadeId) consulta = consulta.eq("unidade_id", unidadeId);
    const { data, error } = await consulta;
    if (error) return json({ error: error.message }, 500, req);

    const descontoPorUnidade = new Map<string, number>();
    for (const r of data || []) {
      if (r.entity === "configVenda") descontoPorUnidade.set(r.unidade_id, descontoAnualValido(r.doc?.descontoAnualPct));
    }

    const planos = (data || [])
      .filter((r) => r.entity === "planos" && r.doc && r.doc.ativo !== false)
      .map((r) => planoPublico(r.doc, r.unidade_id, descontoPorUnidade.get(r.unidade_id) ?? DESCONTO_ANUAL_PADRAO))
      .filter((p) => !soSite || visivelNoSite(p))
      .filter((p) => !categoria || p.categoria === categoria)
      .sort(ordenarPlanos);

    if (unidadeId) return json({ planos }, 200, req);

    const ids = new Set(planos.map((p) => p.unidade_id));
    const { data: unidades, error: uErr } = await admin.from("unidades").select("id, nome, cidade").order("nome");
    if (uErr) return json({ error: uErr.message }, 500, req);
    return json({ unidades: (unidades || []).filter((u) => ids.has(u.id)), planos }, 200, req);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? "Erro interno" }, 500, req);
  }
});
```

- [ ] **Step 6: Checar tipos e testes juntos**

Run: `cd supabase/functions && deno check planos-publicos/index.ts _shared/catalogo.ts && cd ../.. && deno test supabase/functions/_shared/`
Expected: check sem erros; testes `22 passed | 0 failed`

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/_shared/catalogo.ts supabase/functions/_shared/catalogo_test.ts supabase/functions/planos-publicos/index.ts
git commit -m "feat(venda-site): catalogo publico com sob consulta, destaque, beneficios e preco anual"
```

---
