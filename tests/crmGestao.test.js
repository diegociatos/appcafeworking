import test from "node:test";
import assert from "node:assert/strict";
import { servicoDoLead, situacaoDoLead, diasEntre, ultimoContatoDe, registrarContato, marcarPerdido, reabrirLead, alertasDeLeads, desempenhoComercial, motivosDePerda } from "../src/lib/crmGestao.js";

test("serviço do lead: campo explícito vence; senão deduz do texto de interesse", () => {
  assert.equal(servicoDoLead({ servico: "sala_privativa", interesse: "Endereço Fiscal" }), "sala_privativa");
  assert.equal(servicoDoLead({ interesse: "Endereço Fiscal + Contabilidade" }), "endereco_fiscal");
  assert.equal(servicoDoLead({ interesse: "Sala Privativa" }), "sala_privativa");
  assert.equal(servicoDoLead({ interesse: "Auditório (evento)" }), "sala_reuniao");
  assert.equal(servicoDoLead({ interesse: "Sala Compartilhada" }), "coworking");
  assert.equal(servicoDoLead({ interesse: "Coworking Mensal" }), "coworking");
  assert.equal(servicoDoLead({ interesse: "" }), "outro");
  assert.equal(servicoDoLead({ servico: "inexistente", interesse: "Sala Privativa" }), "sala_privativa");
});

test("situação: ganho (fechado), perdido e aberto; perdido vence o fechado", () => {
  assert.equal(situacaoDoLead({ etapa: "fechado" }), "ganho");
  assert.equal(situacaoDoLead({ etapa: "contato" }), "aberto");
  assert.equal(situacaoDoLead({ etapa: "contato", perdido: { motivo: "Preço" } }), "perdido");
});

test("dias entre datas e último contato (lead antigo sem data não gera alerta de parado)", () => {
  assert.equal(diasEntre("2026-12-20", "2026-12-30"), 10);
  assert.equal(diasEntre("2026-12-30T23:59:00-03:00", "2026-12-31"), 1);
  assert.equal(diasEntre("", "2026-12-31"), null);
  assert.equal(ultimoContatoDe({ criadoEm: "2026-12-01T10:00:00Z", ultimoContatoEm: "2026-12-10T10:00:00Z" }), "2026-12-10");
  assert.equal(ultimoContatoDe({ nome: "legado" }), null);
});

test("registrar contato mantém o primeiro contato; perder e reabrir não perdem dados", () => {
  const l = { id: "a", nome: "X", criadoEm: "2026-12-01" };
  const c1 = registrarContato(l, "2026-12-05T10:00:00Z");
  assert.equal(c1.primeiroContatoEm, "2026-12-05T10:00:00Z");
  const c2 = registrarContato(c1, "2026-12-09T10:00:00Z");
  assert.equal(c2.primeiroContatoEm, "2026-12-05T10:00:00Z");
  assert.equal(c2.ultimoContatoEm, "2026-12-09T10:00:00Z");
  const p = marcarPerdido(c2, "Preço", "2026-12-10T10:00:00Z");
  assert.deepEqual(p.perdido, { motivo: "Preço", em: "2026-12-10T10:00:00Z" });
  const r = reabrirLead(p);
  assert.equal(r.perdido, undefined);
  assert.equal(r.nome, "X");
});

test("alertas: só leads em aberto; cada situação cai no alerta certo", () => {
  const hoje = "2026-12-30";
  const leads = [
    { id: "1", etapa: "contato", ultimoContatoEm: "2026-12-20" },
    { id: "2", etapa: "proposta", ultimoContatoEm: "2026-12-29", propostaValidade: "2026-12-31" },
    { id: "3", etapa: "proposta", ultimoContatoEm: "2026-12-29", propostaValidade: "2026-12-25" },
    { id: "4", etapa: "visita", ultimoContatoEm: "2026-12-29", proximoContato: "2026-12-28" },
    { id: "5", etapa: "fechado", ultimoContatoEm: "2026-11-01" },
    { id: "6", etapa: "novo", perdido: { motivo: "Preço" } },
    { id: "7", etapa: "novo" },
  ];
  const a = alertasDeLeads(leads, { hoje, comResponsavel: new Set(["2", "3", "4"]) });
  assert.deepEqual(a.semResponsavel.map((x) => x.lead.id), ["1", "7"]);
  assert.deepEqual(a.semContato.map((x) => [x.lead.id, x.dias]), [["1", 10]]);
  assert.deepEqual(a.propostaVencendo.map((x) => [x.lead.id, x.dias]), [["2", 1]]);
  assert.deepEqual(a.propostaVencida.map((x) => [x.lead.id, x.dias]), [["3", 5]]);
  assert.deepEqual(a.retornoAtrasado.map((x) => [x.lead.id, x.dias]), [["4", 2]]);
  assert.equal(a.total, 6);
});

test("desempenho por serviço, responsável e origem", () => {
  const leads = [
    { id: "1", interesse: "Endereço Fiscal", origem: "Site", etapa: "fechado", valor: 119 },
    { id: "2", interesse: "Endereço Fiscal", origem: "Site", etapa: "contato", valor: 119, prob: 50 },
    { id: "3", interesse: "Sala Privativa", origem: "Instagram", etapa: "fechado", valor: 2890 },
    { id: "4", interesse: "Sala Privativa", origem: "Instagram", etapa: "novo", perdido: { motivo: "Preço" }, valor: 2890, prob: 20 },
    { id: "5", interesse: "Sala Privativa", origem: "Site", etapa: "proposta", valor: 1000, prob: 40 },
  ];
  const porServico = desempenhoComercial(leads, { agrupar: "servico" });
  assert.deepEqual(porServico.map((g) => [g.chave, g.total, g.ganhos, g.perdidos, g.abertos, g.conversaoPct]),
    [["Sala Privativa", 3, 1, 1, 1, 33], ["Endereço Fiscal", 2, 1, 0, 1, 50]]);
  assert.equal(porServico[0].valorGanho, 2890);
  assert.equal(porServico[0].pipeline, 400);
  const resp = { 1: "Gabriela", 3: "Gabriela", 5: "Diego" };
  const porResp = desempenhoComercial(leads, { agrupar: "responsavel", responsavelDe: (l) => resp[l.id] });
  assert.deepEqual(porResp.map((g) => [g.chave, g.total]), [["Gabriela", 2], ["Sem responsável", 2], ["Diego", 1]]);
  assert.deepEqual(desempenhoComercial(leads, { agrupar: "origem" }).map((g) => [g.chave, g.total]), [["Site", 3], ["Instagram", 2]]);
  assert.deepEqual(desempenhoComercial([], {}), []);
});

test("motivos de perda ordenados por frequência", () => {
  const leads = [{ perdido: { motivo: "Preço" } }, { perdido: { motivo: "Preço" } }, { perdido: { motivo: "Localização" } }, {}];
  assert.deepEqual(motivosDePerda(leads), [{ motivo: "Preço", n: 2 }, { motivo: "Localização", n: 1 }]);
});
