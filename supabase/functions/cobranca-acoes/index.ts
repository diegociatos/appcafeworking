// ============================================================================
// Edge Function: cobranca-acoes  (reenviar, cancelar e dar baixa manual numa
// cobrança do Asaas)
//
// POST /functions/v1/cobranca-acoes
// body: { acao: "reenviar" | "cancelar" | "baixa_manual", cobranca_id,
//         email?, data_pagamento?, valor? }
//
// Quem pode: admin da plataforma ou master/financeiro da unidade da cobrança
// (mesma regra de asaas-cobranca). Só cobrança pendente ou vencida.
//
// - reenviar: manda de novo o e-mail "cobranca_nova" com o link de pagamento.
// - cancelar: apaga o pagamento no Asaas e marca a cobrança como cancelada.
// - baixa_manual: registra "recebido em dinheiro" no Asaas (cliente pagou por
//   fora) e repete o evento de recebimento no asaas-webhook, que dá a baixa no
//   financeiro, emite a nota e avisa — o mesmo caminho de um pagamento normal.
// ============================================================================

import { handleOptions, json } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabaseAdmin.ts";
import { podeMexerNoDinheiro, recusaSemFinanceiro } from "../_shared/permissoes.ts";
import { dispatchNotificacao } from "../_shared/notify/index.ts";
import { asaas, credenciaisAsaas, ErroAsaas } from "../_shared/asaas.ts";
import { hojeBRT } from "../_shared/venda.ts";
import { planejarAcao } from "../_shared/cobrancaAcoes.ts";
import { reaplicarNoWebhook } from "../_shared/reconciliacaoDb.ts";

Deno.serve(async (req) => {
  const pre = handleOptions(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    if (!body?.cobranca_id) return json({ error: "Campo obrigatório ausente: cobranca_id" }, 400);

    const user = userClient(req);
    const { data: auth } = await user.auth.getUser();
    if (!auth?.user) return json({ error: "Não autenticado" }, 401);
    const admin = adminClient();

    const { data: cob } = await admin.from("cobrancas").select("*").eq("id", String(body.cobranca_id)).maybeSingle();
    // a permissão vem da unidade da cobrança, nunca de um campo enviado pelo navegador
    if (cob && !(await podeMexerNoDinheiro(admin, auth.user.id, cob.unidade_id))) {
      return recusaSemFinanceiro("Alterar cobrança");
    }

    const plano = planejarAcao(body.acao, cob, body, hojeBRT());
    if (!plano.ok) return json({ error: plano.erro }, plano.status);

    if (plano.acao === "reenviar") {
      const r = await dispatchNotificacao(admin, {
        unidade_id: cob.unidade_id, evento: "cobranca_nova", email: plano.email, cliente: cob.cliente,
        copiaFinanceira: true,
        dados: {
          valor: Number(cob.valor), vencimento: cob.vencimento, descricao: cob.descricao,
          invoiceUrl: cob.invoice_url, pdfUrl: cob.boleto_url, pixCopiaCola: cob.pix_payload, linhaDigitavel: cob.linha_digitavel,
        },
      });
      if (!r.ok && !r.ignorado) return json({ error: `Não foi possível enviar o e-mail: ${r.erro}` }, 502);
      console.log("cobranca-acoes reenviar", cob.id, auth.user.id);
      return json({ ok: true, acao: "reenviar", email: plano.email });
    }

    const cred = await credenciaisAsaas(admin, cob.unidade_id);
    if (!cred) return json({ error: "Chave da API Asaas não configurada para esta unidade." }, 412);

    if (plano.acao === "cancelar") {
      try {
        await asaas(cred, `/payments/${cob.asaas_payment_id}`, "DELETE");
      } catch (e) {
        // 404 = já não existe lá; segue e acerta o lado de cá
        if (!(e instanceof ErroAsaas && e.status === 404)) throw e;
      }
      // o webhook PAYMENT_DELETED também vai marcar; aqui garante já na tela e não reabre o que mudou no meio
      await admin.from("cobrancas").update({ status: "cancelado" }).eq("id", cob.id).in("status", ["pendente", "vencido"]);
      console.log("cobranca-acoes cancelar", cob.id, auth.user.id);
      return json({ ok: true, acao: "cancelar" });
    }

    // baixa manual
    await asaas(cred, `/payments/${cob.asaas_payment_id}/receiveInCash`, "POST", {
      paymentDate: plano.dataPagamento, value: plano.valor, notifyCustomer: false,
    });
    const pagamento = await asaas(cred, `/payments/${cob.asaas_payment_id}`);
    let baixa = "webhook";
    try {
      await reaplicarNoWebhook("PAYMENT_RECEIVED", pagamento);
    } catch (e) {
      // o Asaas já registrou; a reconciliação diária refaz a baixa se isto falhar
      baixa = "pendente";
      console.error("cobranca-acoes baixa_manual webhook", cob.id, (e as Error).message);
    }
    console.log("cobranca-acoes baixa_manual", cob.id, plano.valor, plano.dataPagamento, auth.user.id);
    return json({
      ok: true, acao: "baixa_manual", baixa,
      ...(baixa === "pendente" ? { aviso: "Recebimento registrado no Asaas, mas a baixa no sistema ainda vai ser concluída pela rotina diária." } : {}),
    });
  } catch (e) {
    if (e instanceof ErroAsaas) return json({ error: e.message }, e.status >= 400 && e.status < 500 ? 422 : 502);
    console.error("cobranca-acoes", e);
    return json({ error: (e as Error).message ?? "Erro interno" }, 500);
  }
});
