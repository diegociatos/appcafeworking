### Task 4: `iniciar-assinatura` com mensal/anual, sem senha e token de status

**Files:**
- Modify: `C:\dev\appcafe\supabase\functions\iniciar-assinatura\index.ts` (substituição completa)

**Interfaces:**
- Consumes: `billingTypePara`, `precoAnual`, `descontoAnualValido`, `payloadAssinaturaAsaas({ciclo})` (Task 1); colunas `status_token`, `senha_definida` (Task 2); `contratoVigente`, `aceiteConfere`, `registrarAceite` (`_shared/contratos.ts`); `asaas`, `credenciaisAsaas`, `cancelarNoAsaas`, `pixDoPagamento` (`_shared/asaas.ts`)
- Produces: `POST /functions/v1/iniciar-assinatura` body `{ nome, email, documento, telefone?, unidade_id, plano_id, periodicidade?: "mensal"|"anual", forma?: "PIX"|"BOLETO"|"CREDIT_CARD", senha?, aceite?: {modelo_id, hash}, origem?: "site"|"app", turnstile? }` → `201 { ok, checkoutUrl, payment_id, pix_payload, pix_imagem, boleto_url, plano, valor, periodicidade, forma, status_token, recorrente, fidelidade_meses }`. `pending_signups.recorrencia` passa a valer `mensal | anual | avulso`.

Não há teste unitário de Edge Function neste repositório: a regra está coberta pelos testes das Tasks 1 e 3, e a função é verificada por `deno check` aqui e ponta a ponta no sandbox (Task 12).

- [ ] **Step 1: Substituir o arquivo** `iniciar-assinatura/index.ts` por:

```ts
// ============================================================================
// Edge Function: iniciar-assinatura  (checkout do plano — site e autocadastro)
//
// POST /functions/v1/iniciar-assinatura   (deploy com --no-verify-jwt)
// body: { nome, email, documento, telefone?, unidade_id, plano_id,
//         periodicidade?: "mensal" | "anual", forma?: "PIX" | "BOLETO" | "CREDIT_CARD",
//         senha?, aceite?: { modelo_id, hash }, origem?: "site" | "app", turnstile? }
//
// Regras (Diego, 14/09/2026):
//   mensal → só cartão, assinatura MONTHLY, valor do plano
//   anual  → PIX, boleto ou cartão à vista, assinatura YEARLY,
//            valor = 12 × preço − desconto da unidade (padrão 10%)
//   plano avulso → uma cobrança; plano sob consulta → recusado
//
// Sem senha no corpo (compra pelo site): o login nasce com senha aleatória e o
// asaas-webhook manda o link de criar senha quando o pagamento confirma.
// Devolve status_token para a página de pagamento acompanhar a compra.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleOptions, json } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabaseAdmin.ts";
import { ipDaReq } from "../_shared/audit.ts";
import { asaas, cancelarNoAsaas, type CredAsaas, credenciaisAsaas, pixDoPagamento } from "../_shared/asaas.ts";
import { verificarTurnstile } from "../_shared/turnstile.ts";
import { aceiteConfere, contratoVigente, registrarAceite } from "../_shared/contratos.ts";
import {
  billingTypePara, categoriaValida, DESCONTO_ANUAL_PADRAO, descontoAnualValido, documentoValido, emailValido,
  hojeBRT, normalizarDocumento, payloadAssinaturaAsaas, precoAnual,
} from "../_shared/venda.ts";

const JANELA_RETOMADA_MS = 48 * 3600_000;
const BLOQUEIO = "876000h"; // ~100 anos

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

async function primeiraFatura(cred: CredAsaas, subscriptionId: string): Promise<Linha | null> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const lista = await asaas(cred, `/subscriptions/${subscriptionId}/payments`);
    const pagamentos = (lista?.data || []) as Linha[];
    if (pagamentos.length) return pagamentos.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

async function descontoDaUnidade(admin: SupabaseClient, unidadeId: string): Promise<number> {
  const { data } = await admin.from("app_state").select("doc")
    .eq("entity", "configVenda").eq("unidade_id", unidadeId).eq("item_id", "geral").maybeSingle();
  return data ? descontoAnualValido(data.doc?.descontoAnualPct) : DESCONTO_ANUAL_PADRAO;
}

async function descartarTentativa(admin: SupabaseClient, anterior: Linha) {
  const { data: claim } = await admin.from("pending_signups").update({ status: "cancelado" })
    .eq("id", anterior.id).eq("status", "aguardando").select("id");
  if (!claim?.length) return;
  const cred = await credenciaisAsaas(admin, anterior.unidade_id);
  if (cred) await cancelarNoAsaas(cred, { subscriptionId: anterior.asaas_subscription_id, paymentId: anterior.asaas_payment_id });
  if (anterior.user_id) {
    try {
      const { data } = await admin.auth.admin.getUserById(anterior.user_id);
      const bloqueadoAte = data?.user?.banned_until ? new Date(data.user.banned_until).getTime() : 0;
      if (bloqueadoAte > Date.now()) await admin.auth.admin.deleteUser(anterior.user_id);
    } catch (e) {
      console.error("descartarTentativa:", (e as Error).message);
    }
  }
}

Deno.serve(async (req) => {
  const pre = handleOptions(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405, req);

  try {
    const body = await req.json().catch(() => ({}));
    const origem = body?.origem === "site" ? "site" : "app";

    if (origem === "site") {
      const robo = await verificarTurnstile(body?.turnstile, ipDaReq(req));
      if (!robo.ok) return json({ error: "Não foi possível confirmar que você não é um robô. Recarregue a página." }, 403, req);
    }

    for (const k of ["nome", "email", "documento", "unidade_id", "plano_id"]) {
      if (!body?.[k]) {
        const msg = k === "documento" ? "Informe seu CPF ou CNPJ (necessário para o pagamento)." : `Campo obrigatório ausente: ${k}`;
        return json({ error: msg }, 400, req);
      }
    }
    const nome = String(body.nome).trim();
    const email = String(body.email).toLowerCase().trim();
    if (!emailValido(email)) return json({ error: "E-mail inválido." }, 400, req);
    const documento = normalizarDocumento(body.documento);
    if (!documentoValido(documento)) return json({ error: "CPF ou CNPJ inválido." }, 400, req);
    const telefone = body.telefone ? String(body.telefone) : null;
    const senhaInformada = typeof body.senha === "string" && body.senha.length > 0;
    if (senhaInformada && body.senha.length < 6) return json({ error: "A senha precisa de pelo menos 6 caracteres." }, 400, req);

    const admin = adminClient();

    const { data: unidade } = await admin.from("unidades").select("id, franqueado_id, nome").eq("id", body.unidade_id).maybeSingle();
    if (!unidade) return json({ error: "Unidade inválida." }, 404, req);

    const { data: planosRows } = await admin.from("app_state").select("doc").eq("entity", "planos").eq("unidade_id", unidade.id);
    const plano = (planosRows || []).map((r) => r.doc).find((p) => p && p.id === body.plano_id && p.ativo !== false);
    if (!plano) return json({ error: "Plano indisponível." }, 404, req);
    if (origem === "site" && plano.venderNoSite !== true) return json({ error: "Plano indisponível para contratação online." }, 404, req);
    if (plano.sobConsulta === true) return json({ error: "Este plano é sob consulta. Peça uma proposta.", codigo: "SOB_CONSULTA" }, 400, req);
    const precoMensal = Number(plano.preco || 0);
    if (!(precoMensal > 0)) return json({ error: "Plano sem preço válido." }, 400, req);

    const recorrente = (plano.recorrencia || "mensal") === "mensal";
    const periodicidade = recorrente ? (body.periodicidade === "anual" ? "anual" : "mensal") : "avulso";
    const billingType = recorrente
      ? billingTypePara(periodicidade, body.forma)
      : (["PIX", "BOLETO", "CREDIT_CARD"].includes(body.forma) ? body.forma : "UNDEFINED");
    if (!billingType) return json({ error: "No plano anual, escolha PIX, boleto ou cartão." }, 400, req);

    const valor = periodicidade === "anual" ? precoAnual(precoMensal, await descontoDaUnidade(admin, unidade.id)) : precoMensal;
    const prazoMinimo = periodicidade === "anual" ? 12 : Math.max(0, Math.floor(Number(plano.prazoMinimoMeses || 0)));
    const categoria = categoriaValida(plano.categoria) ? plano.categoria : null;

    const contrato = categoria ? await contratoVigente(admin, unidade.id, categoria) : null;
    if (origem === "site" && !contrato) {
      return json({ error: "Contratação online indisponível para este plano no momento.", codigo: "SEM_CONTRATO" }, 412, req);
    }
    if (contrato && !aceiteConfere(contrato, body.aceite)) {
      return json({ error: "É preciso aceitar a versão atual do contrato.", codigo: "ACEITE_NECESSARIO", contrato }, 412, req);
    }

    const cred = await credenciaisAsaas(admin, unidade.id);
    if (!cred) return json({ error: "Esta unidade ainda não habilitou pagamentos online." }, 412, req);

    const dadosAceite = {
      unidade_id: unidade.id, cliente_nome: nome, cliente_email: email, cliente_documento: documento,
      plano_id: plano.id, plano_nome: plano.nome, valor, recorrencia: periodicidade,
      prazo_minimo_meses: prazoMinimo, referencia_tipo: "signup" as const, origem,
    };

    // ---- mesma pessoa com compra aguardando pagamento ------------------------
    const { data: anterior } = await admin.from("pending_signups").select("*")
      .eq("email", email).eq("status", "aguardando").maybeSingle();
    if (anterior) {
      const recente = Date.now() - new Date(anterior.created_at).getTime() < JANELA_RETOMADA_MS;
      const mesmaCompra = anterior.plano_id === plano.id && anterior.unidade_id === unidade.id
        && Number(anterior.valor) === valor && anterior.recorrencia === periodicidade;
      if (recente && mesmaCompra && anterior.invoice_url) {
        if (senhaInformada && anterior.user_id) {
          await admin.auth.admin.updateUserById(anterior.user_id, { password: String(body.senha) });
        }
        if (contrato) await registrarAceite(admin, req, contrato, { ...dadosAceite, referencia_id: anterior.id });
        const pix = billingType === "PIX" && anterior.asaas_payment_id
          ? await pixDoPagamento(cred, anterior.asaas_payment_id) : { payload: "", imagem: "" };
        return json({
          ok: true, retomado: true, checkoutUrl: anterior.invoice_url, payment_id: anterior.asaas_payment_id,
          pix_payload: pix.payload, pix_imagem: pix.imagem, boleto_url: null, plano: anterior.plano_nome,
          valor: Number(anterior.valor), periodicidade, forma: billingType, status_token: anterior.status_token,
          recorrente: !!anterior.asaas_subscription_id, fidelidade_meses: anterior.prazo_minimo_meses ?? 0,
        }, 200, req);
      }
      await descartarTentativa(admin, anterior);
    }

    // ---- 1) login bloqueado até pagar ----------------------------------------
    const senha = senhaInformada ? String(body.senha) : `${crypto.randomUUID()}Aa1!`;
    const { data: created, error: cErr } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true, user_metadata: { nome, tipo: "cliente" },
    });
    if (cErr || !created?.user) {
      const dup = /already|registered|exists/i.test(cErr?.message || "");
      return json({
        error: dup
          ? "Você já é cliente. Entre na área do cliente em app.cafeworking.com.br."
          : `Não foi possível criar a conta: ${cErr?.message}`,
        codigo: dup ? "EMAIL_EXISTENTE" : undefined,
      }, dup ? 409 : 422, req);
    }
    const userId = created.user.id;
    await admin.auth.admin.updateUserById(userId, { ban_duration: BLOQUEIO });

    const pendingId = crypto.randomUUID();
    const statusToken = crypto.randomUUID();
    let subscriptionId: string | null = null;
    let pagamento: Linha | null = null;
    let customerId = "";
    const desfazer = async () => {
      await cancelarNoAsaas(cred, { subscriptionId, paymentId: pagamento?.id });
      try { await admin.auth.admin.deleteUser(userId); } catch (_) { /* */ }
    };

    // ---- 2) Asaas --------------------------------------------------------------
    try {
      const descricao = `${plano.nome}${periodicidade === "anual" ? " (anual)" : ""} · ${unidade.nome}`;
      const customer = await asaas(cred, "/customers", "POST", {
        name: nome, cpfCnpj: documento, email, mobilePhone: telefone ? telefone.replace(/\D/g, "") : undefined,
      });
      customerId = customer.id;

      if (recorrente) {
        const assinatura = await asaas(cred, "/subscriptions", "POST", payloadAssinaturaAsaas({
          customer: customer.id, valor, descricao, nextDueDate: hojeBRT(),
          externalReference: `assinatura:${pendingId}`, billingType,
          ciclo: periodicidade === "anual" ? "YEARLY" : "MONTHLY",
        }));
        subscriptionId = assinatura.id;
        pagamento = await primeiraFatura(cred, assinatura.id);
        if (!pagamento) throw new Error("o Asaas não gerou a primeira fatura da assinatura");
      } else {
        pagamento = await asaas(cred, "/payments", "POST", {
          customer: customer.id, billingType, value: valor, dueDate: hojeBRT(new Date(Date.now() + 2 * 864e5)),
          description: descricao, externalReference: `signup:${pendingId}`,
        });
      }
    } catch (e) {
      await desfazer();
      return json({ error: `Não foi possível gerar o pagamento: ${(e as Error).message}` }, 502, req);
    }

    // ---- 3) cadastro pendente --------------------------------------------------
    const { error: pErr } = await admin.from("pending_signups").insert({
      id: pendingId, user_id: userId, unidade_id: unidade.id, franqueado_id: unidade.franqueado_id,
      nome, email, telefone, documento, plano_id: plano.id, plano_nome: plano.nome, valor, emite_nf: !!plano.emiteNF,
      asaas_customer_id: customerId, asaas_payment_id: pagamento!.id, asaas_subscription_id: subscriptionId,
      invoice_url: pagamento!.invoiceUrl || "", status: "aguardando", categoria, recorrencia: periodicidade,
      prazo_minimo_meses: prazoMinimo, direitos: plano.direitos || {}, origem,
      status_token: statusToken, senha_definida: senhaInformada,
    });
    if (pErr) {
      await desfazer();
      const dup = pErr.code === "23505";
      return json({
        error: dup ? "Já existe uma compra em andamento para este e-mail. Tente de novo em instantes." : `Falha ao registrar o cadastro: ${pErr.message}`,
      }, dup ? 409 : 500, req);
    }

    // ---- 4) prova do aceite ----------------------------------------------------
    if (contrato) {
      try {
        const aceiteId = await registrarAceite(admin, req, contrato, { ...dadosAceite, referencia_id: pendingId });
        await admin.from("pending_signups").update({ aceite_id: aceiteId }).eq("id", pendingId);
      } catch (e) {
        console.error(e);
        await admin.from("pending_signups").update({ status: "cancelado" }).eq("id", pendingId);
        await desfazer();
        return json({ error: "Não foi possível registrar o aceite do contrato. Nada foi cobrado; tente de novo." }, 500, req);
      }
    }

    const pix = billingType === "PIX" ? await pixDoPagamento(cred, pagamento!.id) : { payload: "", imagem: "" };

    return json({
      ok: true, checkoutUrl: pagamento!.invoiceUrl || "", payment_id: pagamento!.id,
      pix_payload: pix.payload, pix_imagem: pix.imagem, boleto_url: pagamento!.bankSlipUrl || null,
      plano: plano.nome, valor, periodicidade, forma: billingType, status_token: statusToken,
      recorrente, fidelidade_meses: prazoMinimo,
    }, 201, req);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? "Erro interno" }, 500, req);
  }
});
```

- [ ] **Step 2: Checar tipos e rodar todos os testes**

Run: `cd C:\dev\appcafe\supabase\functions && deno check iniciar-assinatura/index.ts && cd ..\.. && deno test supabase/functions/_shared/`
Expected: check sem erros; `22 passed | 0 failed`

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/iniciar-assinatura/index.ts
git commit -m "feat(venda-site): checkout mensal no cartao e anual com desconto, sem senha e com token de status"
```

---

### Task 5: E-mail de boas-vindas com link para criar a senha

**Files:**
- Modify: `C:\dev\appcafe\supabase\functions\_shared\notify\types.ts`
- Modify: `C:\dev\appcafe\supabase\functions\_shared\notify\templates.ts`
- Test: `C:\dev\appcafe\supabase\functions\_shared\notify\templates_test.ts`
- Modify: `C:\dev\appcafe\supabase\functions\asaas-webhook\index.ts`

**Interfaces:**
- Consumes: `pending_signups.senha_definida` (Task 2); `renderTemplate`, `getNotifProvider` (`_shared/notify/index.ts`)
- Produces: evento de notificação `"assinatura_ativa"` com dados `{ cliente, email, plano, unidade, categoria, linkSenha }`; link redireciona para `APP_URL` (padrão `https://app.cafeworking.com.br`) com `#access_token=…&type=recovery`, tratado na Task 7.

- [ ] **Step 1: Escrever o teste que falha** — `templates_test.ts`:

```ts
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { renderTemplate } from "./templates.ts";

Deno.test("assinatura_ativa com link manda criar a senha", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Mariana", email: "m@exemplo.com", plano: "Fiscal Pro", unidade: "Luxemburgo",
    categoria: "endereco_fiscal", linkSenha: "https://auth.exemplo/verify?token=1",
  });
  assertEquals(m.para, "m@exemplo.com");
  assertStringIncludes(m.assunto, "Fiscal Pro");
  assertStringIncludes(m.html, "Criar minha senha");
  assertStringIncludes(m.html, "https://auth.exemplo/verify?token=1");
  assertStringIncludes(m.html, "cartão CNPJ");
});

Deno.test("assinatura_ativa sem link manda entrar e não fala de documentos fora do endereço fiscal", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Rui", email: "r@exemplo.com", plano: "Coworking Flex", unidade: "Estoril", categoria: "coworking", linkSenha: "",
  });
  assertStringIncludes(m.html, "Entrar na área do cliente");
  assertEquals(m.html.includes("cartão CNPJ"), false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd C:\dev\appcafe && deno test --allow-env supabase/functions/_shared/notify/templates_test.ts`
Expected: FAIL (tipo/template `assinatura_ativa` inexistente)

- [ ] **Step 3: Implementar** — em `types.ts`, trocar `| "reserva";` por:

```ts
  | "reserva"
  | "assinatura_ativa";
```

Em `templates.ts`, dentro de `const TEMPLATES`, logo depois da entrada `reserva: (d) => ({ ... }),` e antes do `};` que fecha o objeto, acrescentar:

```ts
  assinatura_ativa: (d) => ({
    assunto: `${d.plano} ativo no CafeWorking`,
    texto: `Olá ${d.cliente}, seu plano ${d.plano} na unidade ${d.unidade} está ativo. ${d.linkSenha ? `Crie sua senha: ${d.linkSenha}` : `Entre em ${APP_URL}`}`,
    html: layout(
      `Seu plano ${d.plano} está ativo`,
      `Olá <b>${d.cliente}</b>,<br><br>Pagamento confirmado. O plano <b>${d.plano}</b> na unidade <b>${d.unidade}</b> já está ativo.<br><br>
       ${d.linkSenha ? "O próximo passo é criar sua senha para entrar na área do cliente." : "Entre na área do cliente com seu e-mail e senha."}
       ${d.categoria === "endereco_fiscal" ? "<br><br>Na área do cliente, envie o cartão CNPJ e o documento dos sócios. Assim que conferirmos, liberamos o kit para registrar o endereço." : ""}`,
      d.linkSenha ? { label: "Criar minha senha", url: d.linkSenha } : { label: "Entrar na área do cliente", url: APP_URL },
    ),
  }),
```

- [ ] **Step 4: Rodar e ver passar**

Run: `deno test --allow-env supabase/functions/_shared/notify/templates_test.ts`
Expected: `2 passed | 0 failed`

- [ ] **Step 5: Enviar no webhook** — em `asaas-webhook/index.ts`:

(a) Depois da linha `import { garantirCobranca } from "../_shared/cobrancas.ts";` acrescentar:

```ts
import { getNotifProvider, renderTemplate } from "../_shared/notify/index.ts";

const APP_URL = Deno.env.get("APP_URL") ?? "https://app.cafeworking.com.br";

/**
 * Boas-vindas depois da ativação. Compra pelo site não tem senha: gera o link de
 * criar senha (recovery) e manda junto. O link não vai para `notificacoes`
 * porque é uma credencial.
 */
async function enviarBoasVindas(admin: SupabaseClient, ps: Linha) {
  let linkSenha = "";
  if (ps.senha_definida === false) {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery", email: ps.email, options: { redirectTo: `${APP_URL}/` },
    });
    if (error) throw new Error(`link de senha: ${error.message}`);
    linkSenha = data?.properties?.action_link || "";
  }
  const { data: unidade } = await admin.from("unidades").select("nome").eq("id", ps.unidade_id).maybeSingle();
  const msg = renderTemplate("assinatura_ativa", {
    cliente: ps.nome, email: ps.email, plano: ps.plano_nome, unidade: unidade?.nome || "",
    categoria: ps.categoria, linkSenha,
  });
  const envio = await getNotifProvider("email").enviar({ ...msg, para: ps.email });
  await admin.from("notificacoes").insert({
    unidade_id: ps.unidade_id, cliente_nome: ps.nome, destinatario: ps.email, canal: "email",
    evento: "assinatura_ativa", template: "assinatura_ativa", dados: { plano: ps.plano_nome },
    status: envio.ok ? "enviado" : "erro", assunto: msg.assunto, provider_id: envio.providerId ?? null,
    sent_at: envio.ok ? new Date().toISOString() : null, erro: envio.ok ? null : envio.erro,
  });
}
```

(b) Em `ativarCadastro`, trocar:

```ts
    await admin.from("pending_signups").update({ status: "ativo", ativado_em: new Date().toISOString() }).eq("id", ps.id);
    return { clienteId, assinatura };
```

por:

```ts
    await admin.from("pending_signups").update({ status: "ativo", ativado_em: new Date().toISOString() }).eq("id", ps.id);
    try {
      await enviarBoasVindas(admin, ps);
    } catch (e) {
      // e-mail não desfaz a ativação; fica registrado para a equipe reenviar
      console.error(`boas-vindas ${ps.email}:`, (e as Error).message);
    }
    return { clienteId, assinatura };
```

- [ ] **Step 6: Checar tipos**

Run: `cd supabase/functions && deno check asaas-webhook/index.ts _shared/notify/templates.ts enviar-email/index.ts`
Expected: sem erros (o `Record<Evento, …>` obriga a entrada nova existir)

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/_shared/notify/types.ts supabase/functions/_shared/notify/templates.ts supabase/functions/_shared/notify/templates_test.ts supabase/functions/asaas-webhook/index.ts
git commit -m "feat(venda-site): e-mail de boas-vindas com link de criar senha na ativacao"
```

---
