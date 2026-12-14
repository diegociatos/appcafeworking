import { assertEquals } from "jsr:@std/assert@1";
import { planejarAcao } from "./cobrancaAcoes.ts";

const HOJE = "2026-12-14";
const cob = (extra: Record<string, unknown> = {}) => ({
  id: "c1", status: "vencido", valor: 150, cliente_email: "Ana@X.com", asaas_payment_id: "pay_1", tipo: "BOLETO", ...extra,
});

Deno.test("ação inválida e cobrança inexistente", () => {
  assertEquals(planejarAcao("apagar", cob(), {}, HOJE), { ok: false, status: 400, erro: "Ação inválida." });
  assertEquals(planejarAcao("cancelar", null, {}, HOJE), { ok: false, status: 404, erro: "Cobrança não encontrada." });
});

Deno.test("só cobrança pendente ou vencida aceita ação", () => {
  for (const s of ["pago", "cancelado", "estornado"]) {
    const p = planejarAcao("cancelar", cob({ status: s }), {}, HOJE);
    assertEquals(p.ok, false);
    assertEquals(!p.ok && p.status, 409);
  }
  assertEquals(planejarAcao("cancelar", cob({ status: "pendente" }), {}, HOJE).ok, true);
});

Deno.test("reenviar usa o e-mail informado ou o da cobrança, normalizado", () => {
  assertEquals(planejarAcao("reenviar", cob(), {}, HOJE), { ok: true, acao: "reenviar", email: "ana@x.com" });
  assertEquals(planejarAcao("reenviar", cob(), { email: " Fin@Empresa.com " }, HOJE), { ok: true, acao: "reenviar", email: "fin@empresa.com" });
  const sem = planejarAcao("reenviar", cob({ cliente_email: null }), {}, HOJE);
  assertEquals(!sem.ok && sem.status, 400);
  assertEquals(planejarAcao("reenviar", cob(), { email: "isto-nao-e-email" }, HOJE).ok, false);
  // reenviar não precisa de pagamento no Asaas
  assertEquals(planejarAcao("reenviar", cob({ asaas_payment_id: null }), {}, HOJE).ok, true);
});

Deno.test("cancelar e baixar exigem o pagamento no Asaas", () => {
  for (const a of ["cancelar", "baixa_manual"]) {
    const p = planejarAcao(a, cob({ asaas_payment_id: null }), {}, HOJE);
    assertEquals(!p.ok && p.status, 412, a);
  }
});

Deno.test("baixa manual: padrão é hoje e o valor da cobrança", () => {
  assertEquals(planejarAcao("baixa_manual", cob(), {}, HOJE), { ok: true, acao: "baixa_manual", dataPagamento: HOJE, valor: 150 });
  assertEquals(planejarAcao("baixa_manual", cob({ valor: "99.9" }), { data_pagamento: "2026-12-10" }, HOJE),
    { ok: true, acao: "baixa_manual", dataPagamento: "2026-12-10", valor: 99.9 });
  assertEquals(planejarAcao("baixa_manual", cob(), { valor: 149.999 }, HOJE), { ok: true, acao: "baixa_manual", dataPagamento: HOJE, valor: 150 });
});

Deno.test("baixa manual: data futura, data inválida, valor inválido e cartão são recusados", () => {
  assertEquals(planejarAcao("baixa_manual", cob(), { data_pagamento: "2026-12-15" }, HOJE).ok, false);
  assertEquals(planejarAcao("baixa_manual", cob(), { data_pagamento: "14/12/2026" }, HOJE).ok, false);
  assertEquals(planejarAcao("baixa_manual", cob(), { data_pagamento: "2026-02-31" }, HOJE).ok, false);
  assertEquals(planejarAcao("baixa_manual", cob(), { valor: -5 }, HOJE).ok, false);
  assertEquals(planejarAcao("baixa_manual", cob(), { valor: "abc" }, HOJE).ok, false);
  const cartao = planejarAcao("baixa_manual", cob({ tipo: "CREDIT_CARD" }), {}, HOJE);
  assertEquals(!cartao.ok && cartao.status, 412);
});
