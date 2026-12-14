import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  avisosDaRegua, chaveRegua, dadosDoAviso, elegivelParaRegua, ETAPAS_REGUA, etapaDoDia, janelaDaRegua, resumoDosAvisos,
} from "./reguaCobranca.ts";

const HOJE = "2026-12-14";

const cob = (id: string, vencimento: string, extra: Record<string, unknown> = {}) => ({
  id, unidade_id: "lux", cliente: "Ana", cliente_email: "ana@x.com", valor: 150, vencimento, status: "pendente",
  invoice_url: "https://www.asaas.com/i/abc", ...extra,
});

Deno.test("etapas da régua: 3 dias antes, no dia, +1, +7 e +15", () => {
  assertEquals(ETAPAS_REGUA.map((e) => e.id), ["d-3", "d0", "d+1", "d+7", "d+15"]);
  assertEquals(etapaDoDia(-3)?.evento, "boleto_lembrete");
  assertEquals(etapaDoDia(0)?.evento, "boleto_lembrete");
  assertEquals(etapaDoDia(1)?.evento, "boleto_vencido");
  assertEquals(etapaDoDia(15)?.evento, "boleto_vencido");
  assertEquals(etapaDoDia(3), null);
  assertEquals(etapaDoDia(17), null);
});

Deno.test("tolerância de 1 dia só nos avisos de atraso, nunca no lembrete antes de vencer", () => {
  assertEquals(etapaDoDia(2)?.id, "d+1", "webhook do Asaas atrasou um dia");
  assertEquals(etapaDoDia(8)?.id, "d+7");
  assertEquals(etapaDoDia(16)?.id, "d+15");
  assertEquals(etapaDoDia(1)?.id, "d+1");
  // "vence em 3 dias" com 2 dias de atraso não faz sentido: lembrete não tem tolerância
  assertEquals(etapaDoDia(-2), null);
  assertEquals(etapaDoDia(-4), null);
  assertEquals(etapaDoDia(0)?.id, "d0");
});

Deno.test("dia de tolerância não manda de novo quem já recebeu a etapa", () => {
  const jaEnviou = [chaveRegua("c", "2026-12-13", "d+1")];
  // hoje é 14/12: atraso 1 → já enviado; amanhã (atraso 2) ainda é a mesma etapa → continua sem enviar
  assertEquals(avisosDaRegua([cob("c", "2026-12-13")], "2026-12-14", jaEnviou).length, 0);
  assertEquals(avisosDaRegua([cob("c", "2026-12-13")], "2026-12-15", jaEnviou).length, 0);
  // quem não recebeu (cobrança vencida só apareceu no banco no dia 2) recebe a etapa no dia 2
  const tarde = avisosDaRegua([cob("c", "2026-12-13")], "2026-12-15");
  assertEquals(tarde.map((a) => a.etapa), ["d+1"]);
  assertEquals(tarde[0].atraso, 2, "o texto usa o atraso real, não o da etapa");
});

Deno.test("avisosDaRegua: só no dia exato de cada etapa", () => {
  const lista = avisosDaRegua([
    cob("a", "2026-12-17"), // vence em 3 dias → d-3
    cob("b", "2026-12-14"), // vence hoje → d0
    cob("c", "2026-12-13"), // atraso 1 → d+1
    cob("d", "2026-12-07"), // atraso 7 → d+7
    cob("e", "2026-11-29"), // atraso 15 → d+15
    cob("f", "2026-12-16"), // vence em 2 dias → nada
    cob("g", "2026-12-10"), // atraso 4 → nada (entre d+1 e d+7)
    cob("h", "2026-11-20"), // atraso 24 → fora da régua (vai para a Central)
  ], HOJE);
  assertEquals(lista.map((a) => `${a.cobrancaId}:${a.etapa}`), ["a:d-3", "b:d0", "c:d+1", "d:d+7", "e:d+15"]);
  assertEquals(lista.map((a) => a.evento), ["boleto_lembrete", "boleto_lembrete", "boleto_vencido", "boleto_vencido", "boleto_vencido"]);
  assertEquals(lista.map((a) => a.atraso), [-3, 0, 1, 7, 15]);
});

Deno.test("avisosDaRegua não repete etapa já enviada, mas manda a próxima", () => {
  const enviadas = [chaveRegua("c", "2026-12-13", "d+1")];
  assertEquals(avisosDaRegua([cob("c", "2026-12-13")], HOJE, enviadas).length, 0);
  // a mesma cobrança, uma semana depois, é outra etapa
  assertEquals(avisosDaRegua([cob("c", "2026-12-13")], "2026-12-20", enviadas).map((a) => a.etapa), ["d+7"]);
  // vencimento mudou (cobrança reemitida) = chave nova
  assertEquals(avisosDaRegua([cob("c", "2026-12-13")], HOJE, [chaveRegua("c", "2026-11-13", "d+1")]).length, 1);
});

Deno.test("elegivelParaRegua: pago, cancelado, reserva, sem e-mail, sem valor ou sem vencimento ficam de fora", () => {
  assert(elegivelParaRegua(cob("a", "2026-12-13")));
  assert(elegivelParaRegua(cob("a", "2026-12-13", { status: "vencido" })));
  for (const status of ["pago", "cancelado", "estornado"]) assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { status })), false);
  assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { reserva_id: "r_1" })), false);
  assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { cliente_email: "" })), false);
  assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { cliente_email: "sem-arroba" })), false);
  assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { valor: 0 })), false);
  assertEquals(elegivelParaRegua(cob("a", "2026-12-13", { vencimento: null })), false);
});

Deno.test("avisosDaRegua normaliza e-mail e carrega o link de pagamento", () => {
  const [a] = avisosDaRegua([cob("c", "2026-12-13", { cliente_email: "  ANA@X.com ", boleto_url: "https://www.asaas.com/b/1" })], HOJE);
  assertEquals(a.email, "ana@x.com");
  assertEquals(a.invoiceUrl, "https://www.asaas.com/i/abc");
  assertEquals(a.pdfUrl, "https://www.asaas.com/b/1");
  assertEquals(a.valor, 150);
});

Deno.test("janelaDaRegua cobre de 16 dias atrás (15 + tolerância) até 3 dias à frente", () => {
  assertEquals(janelaDaRegua(HOJE), { de: "2026-11-28", ate: "2026-12-17" });
  assertEquals(janelaDaRegua("2027-01-05"), { de: "2026-12-20", ate: "2027-01-08" });
});

Deno.test("dadosDoAviso: lembrete traz dias para vencer, atraso traz dias de atraso", () => {
  const [antes] = avisosDaRegua([cob("a", "2026-12-17")], HOJE);
  assertEquals(dadosDoAviso(antes).diasParaVencer, 3);
  assertEquals(dadosDoAviso(antes).diasAtraso, 0);
  const [depois] = avisosDaRegua([cob("d", "2026-12-07")], HOJE);
  assertEquals(dadosDoAviso(depois).diasAtraso, 7);
  assertEquals(dadosDoAviso(depois).diasParaVencer, 0);
  assertEquals(dadosDoAviso(depois).chave, "d:2026-12-07:d+7");
});

Deno.test("resumoDosAvisos conta por etapa", () => {
  const avisos = avisosDaRegua([cob("a", "2026-12-17"), cob("b", "2026-12-17"), cob("c", "2026-12-13")], HOJE);
  assertEquals(resumoDosAvisos(avisos), { "d-3": 2, "d+1": 1 });
});
