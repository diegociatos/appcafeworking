import { test } from "node:test";
import assert from "node:assert/strict";
import { montarPendencias, aplicarTrabalho, ordenarFila, resumoPendencias, dataLeadISO } from "../src/lib/pendencias.js";

const hoje = { ano: 2026, mes: 11, dia: 30, chave: 20261230 };
const prev = (id, extra) => ({
  id, tipo: "entrada", status: "previsto", valor: 100, mes: 11, ano: 2026, clienteId: "c1", clienteNome: "Cliente Um",
  descricao: `Parcela ${id}`, data: "10/12/2026", dataVencimento: "10/12/2026", categoria: "Receita Operacional Bruta", ...extra,
});
const pago = (id, extra) => ({ ...prev(id), status: "pago", dataPagamento: "15/12/2026", ...extra });
const chaves = (lista) => lista.map((p) => p.chave).sort();

test("título vencido vira pendência financeira de inadimplência, com prazo e data de identificação", () => {
  const [p] = montarPendencias({ lancamentos: [prev("a")] }, hoje);
  assert.equal(p.area, "financeira");
  assert.equal(p.tipo, "Inadimplência");
  assert.equal(p.identificadaEm, "2026-12-10");
  assert.equal(p.prazo, "2026-12-10");
  assert.equal(p.prioridade, "alta"); // 20 dias de atraso
  assert.deepEqual(p.destino, { page: "financeiro", finTab: "inadimplencia" });
  assert.equal(p.responsavelPadrao, "Financeiro");
});

test("a mesma ocorrência nunca aparece duas vezes", () => {
  // vencido + provisionado de contrato sem cobrança: entra só como inadimplência
  const lancs = [prev("a", { contratoId: "k1" }), prev("b"), pago("c", { clienteId: null, clienteNome: "" })];
  const lista = montarPendencias({ lancamentos: lancs }, hoje);
  const comLanc = lista.filter((p) => p.chave.startsWith("lanc:a:"));
  assert.equal(comLanc.length, 1);
  assert.equal(new Set(lista.map((p) => p.chave)).size, lista.length);
});

test("parcela de contrato sem cobrança, ainda no prazo, é 'a faturar'", () => {
  const futuro = prev("f", { contratoId: "k1", mes: 11, data: "05/01/2027", dataVencimento: "05/01/2027" });
  const lista = montarPendencias({ lancamentos: [futuro] }, hoje);
  assert.deepEqual(lista.map((p) => p.tipo), ["Parcela a faturar"]);
  assert.equal(lista[0].prazo, "2026-12-31");
  // com cobrança emitida, deixa de ser pendência
  assert.equal(montarPendencias({ lancamentos: [{ ...futuro, cobrancaId: "x" }] }, hoje).length, 0);
});

test("recebimentos sem cliente e movimentos a conferir viram UM item cada, com a lista dentro", () => {
  const lancs = [pago("1", { clienteId: null, clienteNome: "" }), pago("2", { clienteId: null, clienteNome: "" }), pago("3")];
  const lista = montarPendencias({ lancamentos: lancs }, hoje);
  const sem = lista.find((p) => p.chave === "lote:sem-cliente");
  assert.equal(sem.quantidade, 2);
  assert.equal(sem.itens.length, 2);
  // os dois sem cliente não são contados de novo na conferência do extrato
  const conf = lista.find((p) => p.chave === "lote:conferir-extrato");
  assert.equal(conf.quantidade, 1);
});

test("registro de teste e movimento não operacional não geram pendência", () => {
  const lancs = [prev("t", { teste: true }), pago("tr", { clienteId: null, clienteNome: "", transferenciaId: "x", categoria: "Conta Movimentação" })];
  assert.equal(montarPendencias({ lancamentos: lancs }, hoje).filter((p) => p.area === "financeira" && p.tipo !== "Conferência do extrato").length, 0);
});

test("contratos: a renovar e ativo sem parcela no mês", () => {
  const fimDoContrato = (c) => (c.fim ? { comp: c.fim.ano * 12 + c.fim.mes, ...c.fim } : null);
  const contratos = [
    { id: "k1", status: "ativo", cliente: "A", valorMensal: 500, fim: { ano: 2027, mes: 0 } }, // vence em jan/27 → renovar
    { id: "k2", status: "ativo", cliente: "B", valorMensal: 300, fim: { ano: 2027, mes: 11 } }, // longe, sem parcela no mês
    { id: "k3", status: "ativo", cliente: "C", valorMensal: 300, fim: { ano: 2027, mes: 11 } }, // longe, com parcela no mês
    { id: "k4", status: "encerrado", cliente: "D", valorMensal: 300 },
  ];
  const lancs = [pago("x", { contratoId: "k3" }), pago("y", { contratoId: "k1" })];
  const lista = montarPendencias({ contratos, lancamentos: lancs, fimDoContrato }, hoje);
  const tipos = (id) => lista.filter((p) => p.chave.startsWith(`contrato:${id}:`)).map((p) => p.tipo);
  assert.deepEqual(tipos("k1"), ["Contrato a renovar"]);
  assert.deepEqual(tipos("k2"), ["Contrato ativo sem faturamento"]);
  assert.deepEqual(tipos("k3"), []);
  assert.deepEqual(tipos("k4"), []);
});

test("comercial: lead novo parado é prioridade alta; fechado não entra; proposta recente não entra", () => {
  const leads = [
    { id: "l1", nome: "Ana", etapa: "novo", desde: "20/12", interesse: "Sala" },
    { id: "l2", nome: "Bia", etapa: "fechado", desde: "01/12" },
    { id: "l3", nome: "Caio", etapa: "proposta", desde: "28/12" },
    { id: "l4", nome: "Duda", etapa: "proposta", desde: "20/12" },
  ];
  const lista = montarPendencias({ leads }, hoje).filter((p) => p.area === "comercial");
  assert.deepEqual(chaves(lista), ["lead:l1", "lead:l4"]);
  assert.equal(lista.find((p) => p.chave === "lead:l1").prioridade, "alta");
  assert.equal(lista.find((p) => p.chave === "lead:l1").identificadaEm, "2026-12-20");
});

test("data de lead sem ano: usa o ano mais recente que não seja futuro", () => {
  assert.equal(dataLeadISO("20/12", hoje), "2026-12-20");
  assert.equal(dataLeadISO("15/01", hoje), "2026-01-15");
  assert.equal(dataLeadISO("02/01/2026", hoje), "2026-01-02");
  assert.equal(dataLeadISO("lixo", hoje), "");
  assert.equal(dataLeadISO("31/12", { ano: 2026, mes: 0, dia: 5 }), "2025-12-31");
});

test("operacional: correspondência aguardando, reserva nova do app e estoque baixo", () => {
  const dados = {
    correspondencias: [{ id: "c1", status: "aguardando", urgente: true, cliente: "X", tipo: "Intimação", remetente: "TJMG" }, { id: "c2", status: "retirada" }],
    reservas: [{ id: "r1", origem: "app", vista: false, status: "confirmada", sala: "Sala 1" }, { id: "r2", origem: "app", vista: true }, { id: "r3", origem: "equipe" }],
    estoque: [{ id: "e1", nome: "Café", quantidade: 0, estoqueMinimo: 5 }, { id: "e2", nome: "Copo", quantidade: 50, estoqueMinimo: 5 }],
  };
  const lista = montarPendencias(dados, hoje);
  assert.deepEqual(chaves(lista), ["corresp:c1", "estoque:e1", "reserva:r1"]);
  assert.equal(lista.find((p) => p.chave === "corresp:c1").prioridade, "alta");
  assert.equal(lista.find((p) => p.chave === "estoque:e1").prioridade, "alta");
  assert.ok(lista.every((p) => p.area === "operacional" && p.destino.page && p.acao));
});

test("toda pendência traz os campos pedidos na auditoria", () => {
  const lista = aplicarTrabalho(montarPendencias({ lancamentos: [prev("a")], leads: [{ id: "l", nome: "N", etapa: "novo", desde: "20/12" }], estoque: [{ id: "e", quantidade: 0, estoqueMinimo: 1 }] }, hoje), [], hoje);
  for (const p of lista) {
    for (const campo of ["tipo", "prioridade", "registro", "responsavel", "identificadaEm", "prazo", "status", "acao", "destino", "area"]) assert.ok(campo in p, `${p.chave}: ${campo}`);
  }
});

test("status do trabalho: responsável, prazo, adiada e atrasada", () => {
  const base = montarPendencias({ lancamentos: [prev("a")], leads: [{ id: "l", nome: "N", etapa: "novo", desde: "29/12" }] }, hoje);
  const trabalho = [
    { chave: "lanc:a:vencido", status: "em_andamento", responsavel: "Gabriela", nota: "ligou hoje" },
    { chave: "lead:l", status: "adiada", prazo: "2027-01-10" },
  ];
  const lista = aplicarTrabalho(base, trabalho, hoje);
  const a = lista.find((p) => p.chave === "lanc:a:vencido");
  assert.equal(a.responsavel, "Gabriela");
  assert.equal(a.nota, "ligou hoje");
  assert.equal(a.situacao, "atrasada"); // em andamento, mas o prazo (vencimento) já passou
  const l = lista.find((p) => p.chave === "lead:l");
  assert.equal(l.situacao, "adiada");
  // adiamento vencido volta para a fila
  const volta = aplicarTrabalho(base, [{ chave: "lead:l", status: "adiada", prazo: "2026-12-29" }], hoje).find((p) => p.chave === "lead:l");
  assert.equal(volta.situacao, "aberta");
  // resolvida manualmente não conta na fila
  const res = aplicarTrabalho(base, [{ chave: "lanc:a:vencido", status: "resolvida" }], hoje);
  assert.equal(resumoPendencias(res).abertas, 1);
});

test("fila ordenada por prioridade e prazo; resumo por área", () => {
  const lista = aplicarTrabalho(montarPendencias({
    lancamentos: [prev("a"), prev("b", { dataVencimento: "28/12/2026", data: "28/12/2026" })],
    estoque: [{ id: "e", quantidade: 3, estoqueMinimo: 5 }],
  }, hoje), [], hoje);
  const fila = ordenarFila(lista);
  assert.equal(fila[0].chave, "lanc:a:vencido"); // alta, prazo mais antigo
  assert.equal(fila[fila.length - 1].prioridade, "media");
  const r = resumoPendencias(lista);
  assert.equal(r.abertas, 3);
  assert.equal(r.porArea.financeira, 2);
  assert.equal(r.porArea.operacional, 1);
});
