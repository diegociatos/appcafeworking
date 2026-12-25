import { assertEquals } from "jsr:@std/assert@1";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { reconciliarAsaas, reconciliarBoletos, reconciliarFinanceiro } from "./reconciliacaoDb.ts";

const HOJE = "2026-12-14";

function bancoFalso(tabelas: Record<string, unknown[]>, opcoes: { erro?: Record<string, string>; updateVazio?: boolean } = {}) {
  const updates: { tabela: string; patch: unknown }[] = [];
  const admin = {
    from(tabela: string) {
      let patch: unknown = null;
      const cadeia: Record<string, unknown> = {};
      const volta = () => cadeia;
      for (const m of ["select", "in", "gte", "lte", "not", "order", "limit", "eq"]) cadeia[m] = volta;
      cadeia.update = (p: unknown) => { patch = p; updates.push({ tabela, patch: p }); return cadeia; };
      cadeia.then = (ok: (v: unknown) => unknown) => {
        if (opcoes.erro?.[tabela]) return Promise.resolve({ data: null, error: { message: opcoes.erro[tabela] } }).then(ok);
        if (patch) return Promise.resolve({ data: opcoes.updateVazio ? [] : [{ id: "x" }], error: null }).then(ok);
        return Promise.resolve({ data: tabelas[tabela] || [], error: null }).then(ok);
      };
      return cadeia;
    },
  };
  return { admin: admin as unknown as SupabaseClient, updates };
}

const cob = (id: string, status: string) => ({ id, unidade_id: "lux", asaas_payment_id: `pay_${id}`, status, vencimento: "2026-12-01" });
const bol = (id: string, status = "registrado", conta = "c1") => ({
  id, bank_account_id: conta, banco_boleto_id: `b_${id}`, status, vencimento: "2026-11-01", seu_numero: `S${id}`,
});

Deno.test("Asaas: relatório lista a divergência mas não repete o evento", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "vencido"), cob("b", "pendente")] });
  const reaplicados: string[] = [];
  const r = await reconciliarAsaas(admin, HOJE, {
    modo: "relatorio",
    consultar: (_u, id) => Promise.resolve(id === "pay_a" ? { status: "RECEIVED" } : { status: "PENDING" }),
    reaplicar: (ev) => { reaplicados.push(ev); return Promise.resolve(); },
  });
  assertEquals(r.verificados, 2);
  assertEquals(r.divergencias, [{ id: "a", referencia: "pay_a", de: "vencido", para: "pago", corrigido: false }]);
  assertEquals(r.corrigidos, 0);
  assertEquals(reaplicados, []);
});

Deno.test("Asaas: aplicar repete o evento com o pagamento completo", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "vencido")] });
  const reaplicados: { ev: string; pay: unknown }[] = [];
  const pagamento = { id: "pay_a", status: "RECEIVED", externalReference: "reserva:1" };
  const r = await reconciliarAsaas(admin, HOJE, {
    modo: "aplicar",
    consultar: () => Promise.resolve(pagamento),
    reaplicar: (ev, pay) => { reaplicados.push({ ev, pay }); return Promise.resolve(); },
  });
  assertEquals(r.corrigidos, 1);
  assertEquals(r.divergencias[0].corrigido, true);
  assertEquals(reaplicados, [{ ev: "PAYMENT_RECEIVED", pay: pagamento }]);
});

Deno.test("Asaas: erro numa cobrança não impede as outras e a que falhou não conta como corrigida", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "vencido"), cob("b", "vencido")] });
  const r = await reconciliarAsaas(admin, HOJE, {
    modo: "aplicar",
    consultar: (_u, id) => id === "pay_a" ? Promise.reject(new Error("Asaas 500")) : Promise.resolve({ status: "RECEIVED" }),
    reaplicar: () => Promise.resolve(),
  });
  assertEquals(r.verificados, 1);
  assertEquals(r.corrigidos, 1);
  assertEquals(r.erros, ["asaas pay_a: Asaas 500"]);
});

Deno.test("Asaas: se o webhook recusar a repetição, a divergência não vira corrigida", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "vencido")] });
  const r = await reconciliarAsaas(admin, HOJE, {
    modo: "aplicar",
    consultar: () => Promise.resolve({ status: "RECEIVED" }),
    reaplicar: () => Promise.reject(new Error("asaas-webhook 401: token inválido")),
  });
  assertEquals([r.corrigidos, r.divergencias.length, r.erros.length], [0, 0, 1]);
});

Deno.test("Asaas: respeita o limite por rodada e o prazo", async () => {
  const lista = Array.from({ length: 10 }, (_, i) => cob(`c${i}`, "pendente"));
  const { admin } = bancoFalso({ cobrancas: lista });
  const r = await reconciliarAsaas(admin, HOJE, { modo: "relatorio", limite: 3, consultar: () => Promise.resolve({ status: "PENDING" }) });
  assertEquals(r.verificados, 3);
  const lento = await reconciliarAsaas(admin, HOJE, {
    modo: "relatorio", limite: 10, prazoMs: -1, consultar: () => Promise.resolve({ status: "PENDING" }),
  });
  assertEquals([lento.verificados, lento.interrompida], [0, true]);
});

Deno.test("Boletos: relatório não escreve; aplicar atualiza status e data de pagamento", async () => {
  const rel = bancoFalso({ boletos: [bol("1")] });
  const consulta = () => Promise.resolve({ status: "pago", pagoEm: "2026-11-05T10:00:00Z" });
  const r1 = await reconciliarBoletos(rel.admin, HOJE, { modo: "relatorio", consultar: consulta });
  assertEquals([r1.divergencias.length, r1.corrigidos, rel.updates.length], [1, 0, 0]);

  const ap = bancoFalso({ boletos: [bol("1")] });
  const r2 = await reconciliarBoletos(ap.admin, HOJE, { modo: "aplicar", consultar: consulta });
  assertEquals(r2.corrigidos, 1);
  assertEquals(ap.updates, [{ tabela: "boletos", patch: { status: "pago", paid_at: "2026-11-05T10:00:00Z" } }]);
});

Deno.test("Boletos: cancelado no banco não grava data de pagamento", async () => {
  const { admin, updates } = bancoFalso({ boletos: [bol("1")] });
  await reconciliarBoletos(admin, HOJE, { modo: "aplicar", consultar: () => Promise.resolve({ status: "cancelado" }) });
  assertEquals(updates[0].patch, { status: "cancelado" });
});

Deno.test("Boletos: alguém mexeu no boleto desde a leitura → não conta como corrigido", async () => {
  const { admin } = bancoFalso({ boletos: [bol("1")] }, { updateVazio: true });
  const r = await reconciliarBoletos(admin, HOJE, { modo: "aplicar", consultar: () => Promise.resolve({ status: "pago" }) });
  assertEquals(r.corrigidos, 0);
  assertEquals(r.divergencias[0].corrigido, false);
});

Deno.test("Boletos: conta bancária com erro dá um erro só e pula o resto dessa conta", async () => {
  const { admin } = bancoFalso({ boletos: [bol("1", "registrado", "c1"), bol("2", "registrado", "c1"), bol("3", "registrado", "c2")] });
  let chamadas = 0;
  const r = await reconciliarBoletos(admin, HOJE, {
    modo: "relatorio",
    consultar: (b) => { chamadas++; return b.bank_account_id === "c1" ? Promise.reject(new Error("mTLS recusado")) : Promise.resolve({ status: "registrado" }); },
  });
  assertEquals(r.erros.length, 1);
  assertEquals(r.verificados, 1, "o boleto da outra conta ainda é verificado");
  assertEquals(chamadas, 2);
});

Deno.test("reconciliarFinanceiro: etapa que quebra ao ler o banco não derruba a outra", async () => {
  const { admin } = bancoFalso({ boletos: [bol("1")] }, { erro: { cobrancas: "permission denied" } });
  const r = await reconciliarFinanceiro(admin, HOJE, {
    asaas: { modo: "relatorio" },
    boletos: { modo: "relatorio", consultar: () => Promise.resolve({ status: "pago" }) },
  });
  assertEquals(r.modo, "relatorio");
  assertEquals(r.asaas.erros, ["asaas: cobrancas: permission denied"]);
  assertEquals(r.boletos.divergencias.length, 1);
});

Deno.test("reconciliarFinanceiro: boletos corrigem sem ligar a correção do Asaas", async () => {
  const { admin, updates } = bancoFalso({ cobrancas: [cob("a", "vencido")], boletos: [bol("1")] });
  const reaplicados: string[] = [];
  const r = await reconciliarFinanceiro(admin, HOJE, {
    asaas: { consultar: () => Promise.resolve({ status: "RECEIVED" }), reaplicar: (e) => { reaplicados.push(e); return Promise.resolve(); } },
    boletos: { consultar: () => Promise.resolve({ status: "pago", pagoEm: "2026-12-10" }) },
  });
  assertEquals([r.modo, r.modoBoletos], ["relatorio", "aplicar"]);
  assertEquals(reaplicados, []);
  assertEquals(updates, [{ tabela: "boletos", patch: { status: "pago", paid_at: "2026-12-10" } }]);
});
