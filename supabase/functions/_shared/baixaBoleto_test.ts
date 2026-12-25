import { assertEquals } from "jsr:@std/assert@1";
import { patchConfirmado } from "./baixaBoleto.ts";

Deno.test("patchConfirmado: vale o que o banco responde, não o que o aviso diz", () => {
  const evento = { situacao: "RECEBIDO" };
  // aviso forjado: o banco diz que segue em aberto
  assertEquals(patchConfirmado({ status: "registrado" }, evento), null);
  assertEquals(patchConfirmado({ status: "erro" }, evento), null);
  assertEquals(patchConfirmado({ status: "pago", pagoEm: "2026-12-10" }, evento), {
    status: "pago", paid_at: "2026-12-10", webhook_evento: evento,
  });
  assertEquals(patchConfirmado({ status: "cancelado" }, evento), { status: "cancelado", webhook_evento: evento });
});
