import { test } from "node:test";
import assert from "node:assert/strict";
import { classificarErroEmail, analisarFalhas, resumoComunicacoes, chaveDoEnvio } from "../src/lib/comunicacoes.js";
import { decidirReprocesso } from "../supabase/functions/_shared/notify/reprocesso.ts";

const hoje = { chave: 20261230 };
let seq = 0;
const N = (extra) => ({ id: `n${++seq}`, evento: "nfse_emitida", destinatario: "a@x.com", status: "erro", created_at: "2026-11-10T10:00:00Z", dados: { numero: "55" }, erro: "AADSTS50173: The provided grant has expired", ...extra });
const situacao = (lista, id, opts = { hoje }) => analisarFalhas(lista, opts).find((a) => a.n.id === id)?.situacao;

// --- causa do erro ----------------------------------------------------------

test("erro técnico vira causa em português", () => {
  assert.equal(classificarErroEmail("AADSTS50173: The provided grant has expired due to it being revoked").causa, "token_ms365");
  assert.equal(classificarErroEmail("The recipient mailbox does not exist").causa, "destinatario");
  assert.equal(classificarErroEmail("destinatário sem e-mail").causa, "destinatario");
  assert.equal(classificarErroEmail("HTTP 429 too many requests").causa, "limite");
  assert.equal(classificarErroEmail("503 service unavailable").causa, "provedor");
  assert.equal(classificarErroEmail("", "cancelado").causa, "opt_out");
  assert.equal(classificarErroEmail("algo estranho").causa, "outro");
  assert.equal(classificarErroEmail("AADSTS50173").reenviavel, true);
  assert.equal(classificarErroEmail("mailbox does not exist").reenviavel, false);
});

// --- situação de reenvio ----------------------------------------------------

test("falha de nota fiscal sem envio posterior está pronta para reenviar", () => {
  const f = N({ id: "f1" });
  assert.equal(situacao([f], "f1"), "reenviar");
});

test("se o mesmo conteúdo foi enviado depois, não reenvia (anti-duplicidade)", () => {
  const f = N({ id: "f2" });
  const ok = N({ id: "ok2", status: "enviado", created_at: "2026-12-10T10:00:00Z", erro: null });
  assert.equal(situacao([f, ok], "f2"), "ja_reenviado");
});

test("envio posterior de OUTRO conteúdo (outra nota) não conta como reenvio", () => {
  const f = N({ id: "f3" });
  const outro = N({ id: "ok3", status: "enviado", created_at: "2026-12-10T10:00:00Z", dados: { numero: "99" }, erro: null });
  assert.equal(situacao([f, outro], "f3"), "reenviar");
});

test("destinatário igual com maiúsculas e espaços é o mesmo destinatário", () => {
  const f = N({ id: "f4", destinatario: " A@X.com " });
  const ok = N({ id: "ok4", status: "enviado", created_at: "2026-12-10T10:00:00Z", destinatario: "a@x.com", erro: null });
  assert.equal(situacao([f, ok], "f4"), "ja_reenviado");
  assert.equal(chaveDoEnvio(f), chaveDoEnvio(ok));
});

test("várias falhas do mesmo conteúdo: só a mais recente entra no reenvio", () => {
  const velha = N({ id: "v", created_at: "2026-11-01T10:00:00Z" });
  const nova = N({ id: "nv", created_at: "2026-11-20T10:00:00Z" });
  const r = analisarFalhas([velha, nova], { hoje });
  assert.equal(r.find((a) => a.n.id === "v").situacao, "duplicada");
  assert.equal(r.find((a) => a.n.id === "nv").situacao, "reenviar");
  assert.equal(resumoComunicacoes([velha, nova], r).reenviaveis, 1);
});

test("boleto novo: pago ou cancelado caduca; aberto e no prazo reenvia; aberto e vencido pede conferência; sem checagem pede conferência", () => {
  const b = (id, venc) => N({ id, evento: "boleto_nova", dados: { linhaDigitavel: id, vencimento: venc } });
  const lista = [b("pago", "10/12/2026"), b("prazo", "10/01/2027"), b("vencido", "10/11/2026"), b("semcheque", "10/01/2027")];
  const estado = { pago: false, prazo: true, vencido: true };
  const opts = { hoje, boletoAberto: (n) => estado[n.dados.linhaDigitavel] };
  const r = analisarFalhas(lista, opts);
  const por = Object.fromEntries(r.map((a) => [a.n.dados.linhaDigitavel, a.situacao]));
  assert.deepEqual(por, { pago: "caducou", prazo: "reenviar", vencido: "conferir", semcheque: "conferir" });
});

test("avisos que perdem o sentido, convite e e-mail inválido não entram no reenvio", () => {
  const lista = [
    N({ id: "r", evento: "reserva", dados: { reserva_id: "1" } }),
    N({ id: "l", evento: "boleto_lembrete", dados: { linhaDigitavel: "9" } }),
    N({ id: "c", evento: "convite_acesso" }),
    N({ id: "a", evento: "assinatura_ativa" }),
    N({ id: "d", evento: "nfse_emitida", erro: "recipient mailbox does not exist", dados: { numero: "7" } }),
    N({ id: "o", status: "cancelado", erro: "cliente optou por não receber este tipo de e-mail", dados: { numero: "8" } }),
  ];
  const por = Object.fromEntries(analisarFalhas(lista, { hoje }).map((a) => [a.n.id, a.situacao]));
  assert.deepEqual(por, { r: "caducou", l: "caducou", c: "nao_reenvia", a: "nao_reenvia", d: "corrigir_cadastro", o: "nao_reenvia" });
});

test("resumo conta por causa e por situação", () => {
  const lista = [N({ id: "a1", dados: { numero: "1" } }), N({ id: "a2", dados: { numero: "2" } }), N({ id: "e1", status: "enviado", dados: { numero: "3" }, erro: null })];
  const r = resumoComunicacoes(lista);
  assert.equal(r.enviados, 1);
  assert.equal(r.falhas, 2);
  assert.equal(r.reenviaveis, 2);
  assert.deepEqual(r.porCausa.map((c) => [c.causa, c.n]), [["token_ms365", 2]]);
});

// --- trava no servidor ------------------------------------------------------

test("servidor: enviado e cancelado são recusados; erro é reservado; fila segue o fluxo da fila de saída", () => {
  assert.equal(decidirReprocesso("enviado").acao, "recusar");
  assert.equal(decidirReprocesso("cancelado").acao, "recusar");
  assert.equal(decidirReprocesso("erro").acao, "reservar");
  assert.equal(decidirReprocesso("fila").acao, "processar");
  assert.equal(decidirReprocesso(undefined).acao, "processar");
});
