import { assertEquals } from "jsr:@std/assert@1";
import { divergenciaAsaas, divergenciaBoleto, fatiaDoDia, modoDaReconciliacao, modoDosBoletos } from "./reconciliacao.ts";

Deno.test("Asaas: pago no banco e vencido/pendente aqui vira PAYMENT_RECEIVED", () => {
  assertEquals(divergenciaAsaas({ status: "vencido" }, { status: "RECEIVED" }), { evento: "PAYMENT_RECEIVED", de: "vencido", para: "pago" });
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "RECEIVED_IN_CASH" })?.para, "pago");
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "CONFIRMED" })?.evento, "PAYMENT_CONFIRMED");
});

Deno.test("Asaas: vencido lá e pendente aqui vira PAYMENT_OVERDUE; igual não é divergência", () => {
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "OVERDUE" })?.para, "vencido");
  assertEquals(divergenciaAsaas({ status: "vencido" }, { status: "OVERDUE" }), null);
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "PENDING" }), null);
});

Deno.test("Asaas: cobrança apagada ou estornada no banco", () => {
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "PENDING", deleted: true })?.para, "cancelado");
  assertEquals(divergenciaAsaas({ status: "vencido" }, { status: "REFUNDED" })?.para, "estornado");
});

Deno.test("Asaas: o que já foi baixado ou cancelado aqui nunca é reaberto", () => {
  for (const s of ["pago", "cancelado", "estornado"]) {
    assertEquals(divergenciaAsaas({ status: s }, { status: "OVERDUE" }), null, s);
    assertEquals(divergenciaAsaas({ status: s }, { status: "RECEIVED" }), null, s);
  }
});

Deno.test("Asaas: status desconhecido ou ausente não corrige nada", () => {
  assertEquals(divergenciaAsaas({ status: "pendente" }, { status: "AWAITING_RISK_ANALYSIS" }), null);
  assertEquals(divergenciaAsaas({ status: "pendente" }, {}), null);
});

Deno.test("Boleto: só corrige para pago ou cancelado", () => {
  assertEquals(divergenciaBoleto("registrado", "pago"), { de: "registrado", para: "pago" });
  assertEquals(divergenciaBoleto("vencido", "cancelado")?.para, "cancelado");
  assertEquals(divergenciaBoleto("registrado", "vencido"), null, "vencimento é pela data, não é divergência");
  assertEquals(divergenciaBoleto("registrado", "erro"), null);
  assertEquals(divergenciaBoleto("registrado", "registrado"), null);
  assertEquals(divergenciaBoleto("pago", "cancelado"), null, "boleto já baixado não é reaberto nem cancelado por aqui");
});

Deno.test("fatiaDoDia: lista pequena vai inteira; grande anda uma fatia por dia e dá a volta", () => {
  const lista = Array.from({ length: 10 }, (_, i) => i);
  assertEquals(fatiaDoDia(lista, 20, "2026-12-14"), lista);
  assertEquals(fatiaDoDia([], 5, "2026-12-14"), []);
  assertEquals(fatiaDoDia(lista, 0, "2026-12-14"), []);
  const d1 = fatiaDoDia(lista, 4, "2026-12-14");
  const d2 = fatiaDoDia(lista, 4, "2026-12-15");
  assertEquals(d1.length, 4);
  assertEquals(new Set(d1).size, 4, "sem repetir dentro da fatia, mesmo dando a volta");
  assertEquals(d1.join() === d2.join(), false, "dia seguinte olha outra fatia");
  // em 5 dias seguidos (10 itens, fatia 4) tudo é visitado
  const vistos = new Set<number>();
  for (let d = 14; d < 19; d++) fatiaDoDia(lista, 4, `2026-12-${d}`).forEach((x) => vistos.add(x));
  assertEquals(vistos.size, 10);
});

Deno.test("modoDaReconciliacao: só 'aplicar' corrige; o resto só relata", () => {
  assertEquals(modoDaReconciliacao("aplicar"), "aplicar");
  assertEquals(modoDaReconciliacao(" APLICAR "), "aplicar");
  assertEquals(modoDaReconciliacao("sim"), "relatorio");
  assertEquals(modoDaReconciliacao(undefined), "relatorio");
});

Deno.test("modoDosBoletos: corrige por padrão; 'relatorio' desliga", () => {
  assertEquals(modoDosBoletos(undefined), "aplicar");
  assertEquals(modoDosBoletos(""), "aplicar");
  assertEquals(modoDosBoletos(" Relatorio "), "relatorio");
});
