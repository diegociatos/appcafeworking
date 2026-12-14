import { test } from "node:test";
import assert from "node:assert/strict";
import {
  brDeISO, carteiraDeRecebiveis, cobrancasAVencer, cobrancasEmAtraso, diasEntreISO, grupoDaCentral, isoDeBR, itemDaCentral,
  montarCentral, ordenarCentral, percentualInadimplencia, semaforoInadimplencia, somarDiasISO,
} from "../src/lib/inadimplencia.js";

const HOJE = "2026-12-14";
const cob = (id, vencimento, extra = {}) => ({ id, status: "pendente", valor: 100, vencimento, reservaId: null, ...extra });

test("semáforo: <5% verde, 5–15% amarelo, >15% vermelho (mesma régua do ContaOne)", () => {
  assert.equal(semaforoInadimplencia(0), "verde");
  assert.equal(semaforoInadimplencia(4.9), "verde");
  assert.equal(semaforoInadimplencia(5), "amarelo");
  assert.equal(semaforoInadimplencia(15), "amarelo");
  assert.equal(semaforoInadimplencia(15.1), "vermelho");
  assert.equal(semaforoInadimplencia(null), null);
});

test("percentual: vencido ÷ (vencido + a vencer); sem base não inventa número", () => {
  assert.equal(percentualInadimplencia(100, 900), 10);
  assert.equal(percentualInadimplencia(0, 500), 0);
  assert.equal(percentualInadimplencia(957, 0), 100);
  assert.equal(percentualInadimplencia(0, 0), null);
  assert.equal(percentualInadimplencia(1, 3), 25);
});

test("datas: diferença e soma de dias sem depender do fuso", () => {
  assert.equal(diasEntreISO("2026-12-09", "2026-12-14"), 5);
  assert.equal(diasEntreISO("2026-12-14", "2026-12-09"), -5);
  assert.equal(diasEntreISO("2026-12-31", "2027-01-01"), 1);
  assert.equal(somarDiasISO("2026-12-30", 3), "2027-01-02");
  assert.equal(isoDeBR("14/12/2026"), "2026-12-14");
  assert.equal(brDeISO("2026-12-14"), "14/12/2026");
  assert.equal(isoDeBR("lixo"), null);
});

test("cobrança do Asaas vencida e sem lançamento entra na inadimplência (caso real: assinaturas)", () => {
  const cobrancas = [
    cob("a", "2026-12-09", { status: "vencido", valor: 600 }),
    cob("b", "2026-12-10", { status: "vencido", valor: 119 }),
    cob("c", "2026-12-10", { status: "pendente", valor: 119 }), // pendente com data passada: vencida
  ];
  const r = cobrancasEmAtraso(cobrancas, [], HOJE);
  assert.deepEqual(r.map((x) => [x.c.id, x.dias]), [["a", 5], ["b", 4], ["c", 4]]);
});

test("não conta duas vezes: cobrança que já tem lançamento fica só nos lançamentos", () => {
  const cobrancas = [cob("a", "2026-12-01", { status: "vencido" }), cob("b", "2026-12-01", { status: "vencido" })];
  const lancamentos = [{ id: "l1", tipo: "entrada", status: "previsto", cobrancaId: "a", valor: 100 }];
  assert.deepEqual(cobrancasEmAtraso(cobrancas, lancamentos, HOJE).map((x) => x.c.id), ["b"]);
  // lançamento de saída com o mesmo id não conta como representação
  assert.equal(cobrancasEmAtraso(cobrancas, [{ tipo: "saida", cobrancaId: "a" }], HOJE).length, 2);
});

test("pago, cancelado, estornado e reserva ficam de fora", () => {
  const cobrancas = [
    cob("pago", "2026-12-01", { status: "pago" }),
    cob("canc", "2026-12-01", { status: "cancelado" }),
    cob("est", "2026-12-01", { status: "estornado" }),
    cob("res", "2026-12-01", { status: "vencido", reservaId: "r1" }),
  ];
  assert.equal(cobrancasEmAtraso(cobrancas, [], HOJE).length, 0);
  assert.equal(cobrancasAVencer([cob("res", "2026-12-20", { reservaId: "r1" })], [], HOJE).length, 0);
});

test("a vencer: de hoje até 30 dias, nada vencido nem além da janela", () => {
  const cobrancas = [
    cob("hoje", "2026-12-14"), cob("d10", "2026-12-24"), cob("d30", "2027-01-13"), cob("d31", "2027-01-14"),
    cob("ontem", "2026-12-13"),
  ];
  assert.deepEqual(cobrancasAVencer(cobrancas, [], HOJE, 30).map((x) => x.c.id), ["hoje", "d10", "d30"]);
});

test("carteira soma lançamentos e Asaas e calcula o semáforo", () => {
  const cobrancas = [cob("a", "2026-12-09", { status: "vencido", valor: 600 }), cob("b", "2026-12-20", { valor: 400 })];
  const r = carteiraDeRecebiveis({ lanc: { vencido: 400, aVencer: 1600 }, cobrancas, lancamentos: [], hoje: HOJE });
  assert.equal(r.vencido, 1000);
  assert.equal(r.aVencer, 2000);
  assert.equal(r.pct, 33.3);
  assert.equal(r.semaforo, "vermelho");
  assert.deepEqual(r.asaas, { vencido: 600, qtdVencidas: 1, aVencer: 400, qtdAVencer: 1 });
  const vazio = carteiraDeRecebiveis({ hoje: HOJE });
  assert.equal(vazio.pct, null);
  assert.equal(vazio.semaforo, null);
});

test("grupos da Central: hoje, ontem, atrasados e próximos 7 dias", () => {
  assert.equal(grupoDaCentral("2026-12-14", HOJE), "hoje");
  assert.equal(grupoDaCentral("2026-12-13", HOJE), "ontem");
  assert.equal(grupoDaCentral("2026-12-01", HOJE), "atrasados");
  assert.equal(grupoDaCentral("2026-12-15", HOJE), "proximos");
  assert.equal(grupoDaCentral("2026-12-21", HOJE), "proximos");
  assert.equal(grupoDaCentral("2026-12-22", HOJE), null, "mais de 7 dias à frente não entra");
});

const item = (chave, vencimento, extra = {}) => itemDaCentral({
  chave, origem: "lancamento", cliente: `Cliente ${chave}`, descricao: "Mensalidade", valor: 100, vencimento, ...extra,
}, HOJE);

test("item da Central: fora da janela vira null; carrega atraso e último contato", () => {
  assert.equal(item("x", "2027-03-01"), null);
  const i = item("a", "2026-12-01", { contatos: [{ data: "10/12/2026", canal: "WhatsApp", obs: "" }] });
  assert.equal(i.grupo, "atrasados");
  assert.equal(i.dias, 13);
  assert.equal(i.ultimoContato.canal, "WhatsApp");
  assert.equal(i.cobradoHoje, false);
  assert.equal(item("b", "2026-12-01", { contatos: [{ data: "14/12/2026", canal: "E-mail" }] }).cobradoHoje, true);
});

test("promessa de pagamento: vigente tira o título da fila; vencida volta como quebrada, no topo", () => {
  const vigente = item("v", "2026-12-01", { contatos: [{ data: "10/12/2026", canal: "WhatsApp", promessaAte: "2026-12-16" }] });
  assert.equal(vigente.promessaVigente, true);
  assert.equal(vigente.promessaQuebrada, false);
  const hojeMesmo = item("h", "2026-12-01", { contatos: [{ data: "10/12/2026", canal: "WhatsApp", promessaAte: "2026-12-14" }] });
  assert.equal(hojeMesmo.promessaVigente, true, "prometeu pagar até hoje: ainda vale hoje");
  const quebrada = item("q", "2026-12-05", { contatos: [{ data: "08/12/2026", canal: "WhatsApp", promessaAte: "2026-12-12" }] });
  assert.equal(quebrada.promessaQuebrada, true);
  // vale a promessa mais recente
  const nova = item("n", "2026-12-05", { contatos: [
    { data: "08/12/2026", canal: "WhatsApp", promessaAte: "2026-12-12" },
    { data: "13/12/2026", canal: "Telefone", promessaAte: "2026-12-18" },
  ] });
  assert.equal(nova.promessaVigente, true);
  assert.equal(nova.promessaAte, "2026-12-18");

  const normal = item("m", "2026-12-01");
  const ordem = ordenarCentral([normal, quebrada]).map((x) => x.chave);
  assert.deepEqual(ordem, ["q", "m"]);
});

test("montarCentral separa os grupos, ordena por atraso e totaliza", () => {
  const itens = [
    item("hoje", "2026-12-14"), item("ontem", "2026-12-13"), item("a30", "2026-11-14"), item("a5", "2026-12-09", { valor: 250 }),
    item("prox", "2026-12-18"), item("prom", "2026-12-01", { contatos: [{ data: "10/12/2026", canal: "WhatsApp", promessaAte: "2026-12-20" }] }),
    item("fora", "2027-02-01"),
  ];
  const c = montarCentral(itens);
  assert.deepEqual(c.hoje.itens.map((x) => x.chave), ["hoje"]);
  assert.deepEqual(c.ontem.itens.map((x) => x.chave), ["ontem"]);
  assert.deepEqual(c.atrasados.itens.map((x) => x.chave), ["a30", "a5"], "maior atraso primeiro");
  assert.equal(c.atrasados.total, 350);
  assert.deepEqual(c.proximos.itens.map((x) => x.chave), ["prox"]);
  assert.deepEqual(c.emPromessa.itens.map((x) => x.chave), ["prom"]);
});
