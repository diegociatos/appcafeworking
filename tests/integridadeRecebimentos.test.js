import { test } from "node:test";
import assert from "node:assert/strict";
import { sugerirConciliacoes } from "../src/lib/conciliacao.js";
import { relatorioInconsistencias } from "../src/lib/inconsistencias.js";
import { resumoRecebiveis, vencimentosAte, ehTeste } from "../src/lib/financeiro.js";
import { movimentoDoPeriodo, ehOperacional } from "../src/lib/indicadores.js";
import { cobrancasEmAtraso } from "../src/lib/inadimplencia.js";
import { mapCobrancaDb } from "../src/lib/recebimentosOnline.js";

const hoje = { ano: 2026, mes: 11, dia: 30, chave: 20261230 };
const E = (id, extra) => ({ id, tipo: "entrada", status: "previsto", valor: 500, clienteId: "c1", ano: 2026, mes: 10, dataVencimento: "05/11/2026", data: "05/11/2026", categoria: "Receita Operacional Bruta", subcategoria: "Sala", contaId: "b1", ...extra });
const pago = (id, extra) => E(id, { status: "pago", dataPagamento: "06/11/2026", ...extra });

// --- conciliação segura ------------------------------------------------------

test("aluguel mensal: o pagamento de novembro só é sugerido para a parcela de novembro", () => {
  const lanc = [
    E("nov", { mes: 10, dataVencimento: "05/11/2026" }),
    E("dez", { mes: 11, dataVencimento: "05/12/2026", data: "05/12/2026" }),
    E("jan", { mes: 0, ano: 2027, dataVencimento: "05/01/2027", data: "05/01/2027" }),
    pago("pg-nov", { id: "pg-nov", mes: 10, dataPagamento: "06/11/2026" }),
  ];
  const s = sugerirConciliacoes(lanc);
  assert.deepEqual(s.map((x) => x.previsto.id), ["nov"]);
  assert.equal(s[0].nivel, "alta");
  assert.ok(s[0].motivos.includes("mesma competência"));
});

test("mesmo cliente e valor mas competência e janela diferentes: nenhuma sugestão", () => {
  const lanc = [E("dez", { mes: 11, dataVencimento: "05/12/2026" }), pago("velho", { mes: 2, dataVencimento: "05/03/2026", dataPagamento: "06/03/2026", data: "06/03/2026" })];
  assert.deepEqual(sugerirConciliacoes(lanc), []);
});

test("valor diferente em um centavo ou cliente diferente não casa", () => {
  const lanc = [E("a"), pago("p1", { valor: 500.01 }), pago("p2", { clienteId: "c2" })];
  assert.deepEqual(sugerirConciliacoes(lanc), []);
});

test("pagamento de parcela de contrato de outra competência ou outro contrato não vale", () => {
  const lanc = [
    E("dez", { mes: 11, dataVencimento: "20/12/2026", contratoId: "ct1" }),
    pago("p-nov", { mes: 10, contratoId: "ct1", dataPagamento: "25/11/2026" }),
    pago("p-outro", { mes: 11, contratoId: "ct2", dataPagamento: "21/12/2026" }),
  ];
  assert.deepEqual(sugerirConciliacoes(lanc), []);
});

test("dois pagamentos possíveis para o mesmo título: ambos 'media' com aviso, nunca 'alta'", () => {
  const lanc = [E("t"), pago("p1"), pago("p2", { dataPagamento: "07/11/2026" })];
  const s = sugerirConciliacoes(lanc);
  assert.equal(s.length, 2);
  assert.ok(s.every((x) => x.nivel === "media" && x.avisos.length));
});

test("pagamento já usado por outra conciliação não é sugerido de novo", () => {
  const lanc = [E("t"), pago("p1"), E("ja", { status: "conciliado", conciliadoCom: "p1" })];
  assert.deepEqual(sugerirConciliacoes(lanc), []);
});

test("vínculo direto por boleto vale mesmo com a data fora da janela", () => {
  const lanc = [E("t", { boletoId: "b9", dataVencimento: "05/03/2026", mes: 2 }), pago("p", { boletoId: "b9", mes: 10, dataPagamento: "20/11/2026" })];
  const s = sugerirConciliacoes(lanc);
  assert.equal(s.length, 1);
  assert.ok(s[0].motivos.includes("mesmo boleto"));
});

test("reserva avulsa pendente e registro de teste não são sugeridos", () => {
  const lanc = [E("r", { origem: "reserva" }), E("t", { teste: true }), pago("p")];
  assert.deepEqual(sugerirConciliacoes(lanc), []);
});

// --- marca de teste ----------------------------------------------------------

test("registro de teste fica fora dos indicadores, da inadimplência e da projeção", () => {
  const lanc = [E("real", { dataVencimento: "05/12/2026", mes: 11 }), E("qa", { dataVencimento: "05/12/2026", mes: 11, teste: true, valor: 999 })];
  assert.equal(ehTeste(lanc[1]), true);
  assert.equal(ehOperacional(lanc[1]), false);
  const venc = resumoRecebiveis(lanc, hoje).itens.filter((x) => x.classe === "vencido").map((x) => x.l.id);
  assert.deepEqual(venc, ["real"]);
  const pagos = [pago("a", { mes: 11, data: "10/12/2026", dataPagamento: "10/12/2026" }), pago("b", { mes: 11, data: "10/12/2026", dataPagamento: "10/12/2026", teste: true, valor: 700 })];
  assert.equal(movimentoDoPeriodo(pagos, { ano: 2026, mes: 11, regime: "caixa" }).entradas, 500);
  assert.equal(vencimentosAte([E("x", { dataVencimento: "02/01/2027", teste: true })], { ano: 2026, mes: 11, dia: 30, chave: 20261230 }, 7).receber, 0);
});

test("cobrança de teste não entra na inadimplência do Asaas; a coluna ausente vale 'não é teste'", () => {
  const c = mapCobrancaDb({ id: "1", unidade_id: "u", valor: 10, vencimento: "2026-12-01", status: "pendente" });
  assert.equal(c.teste, false);
  assert.equal(mapCobrancaDb({ id: "2", eh_teste: true, valor: 10 }).teste, true);
  assert.equal(c.lancamentoId, null);
  const lista = [{ ...c, id: "a" }, { ...c, id: "b", teste: true }];
  assert.deepEqual(cobrancasEmAtraso(lista, [], "2026-12-30").map((x) => x.c.id), ["a"]);
});

// --- relatório de inconsistências -------------------------------------------

const grupo = (r, id) => r.grupos.find((g) => g.id === id);

test("relatório: sem cliente, sem subcategoria, sem conta, vencimento inválido", () => {
  const lanc = [
    pago("sc", { clienteId: undefined, valor: 100 }),
    pago("ss", { subcategoria: "", valor: 50 }),
    pago("sconta", { contaId: undefined, valor: 30 }),
    E("sem-data", { dataVencimento: undefined, data: "—", mes: undefined }),
    pago("transf", { transferenciaId: "t", categoria: "Conta Movimentação", clienteId: undefined, contaId: undefined }),
  ];
  const r = relatorioInconsistencias({ lancamentos: lanc, hoje });
  assert.deepEqual(grupo(r, "sem_cliente").itens.map((x) => x.id), ["sc"]);
  assert.equal(grupo(r, "sem_cliente").total, 100);
  assert.deepEqual(grupo(r, "sem_subcategoria").itens.map((x) => x.id), ["ss"]);
  assert.deepEqual(grupo(r, "sem_conta").itens.map((x) => x.id), ["sconta"]);
  assert.deepEqual(grupo(r, "vencimento_invalido").itens.map((x) => x.id), ["sem-data"]);
});

test("relatório: cobrança paga mas título em aberto, e cobrança paga sem lançamento", () => {
  const lanc = [E("t1", { cobrancaId: "cob1" }), E("t2", { boletoId: "bol1" })];
  const cobrancas = [
    { id: "cob1", status: "pago", valor: 500, cliente: "A" },
    { id: "cob2", status: "pago", valor: 80, cliente: "B", origem: "site", descricao: "Day pass" },
    { id: "cob3", status: "pago", valor: 99, cliente: "C", teste: true },
  ];
  const r = relatorioInconsistencias({ lancamentos: lanc, cobrancas, boletos: [{ id: "bol1", status: "pago" }], hoje });
  assert.deepEqual(grupo(r, "pago_sem_baixa").itens.map((x) => x.id).sort(), ["t1", "t2"]);
  assert.deepEqual(grupo(r, "cobranca_sem_lancamento").itens.map((x) => x.id), ["cob2"]);
});

test("relatório: duplicidade só com cliente, valor, dia e conta iguais", () => {
  const lanc = [
    pago("a", { dataPagamento: "10/11/2026" }), pago("b", { dataPagamento: "10/11/2026" }),
    pago("c", { dataPagamento: "11/11/2026" }),
    pago("d", { dataPagamento: "10/11/2026", contaId: "b2" }),
  ];
  const g = grupo(relatorioInconsistencias({ lancamentos: lanc, hoje }), "possivel_duplicidade");
  assert.equal(g.itens.length, 1);
  assert.equal(g.itens[0].valor, 1000);
});

test("relatório: possível teste só pelo texto e só se ainda não marcado", () => {
  const lanc = [pago("q1", { descricao: "Cobrança QA teste" }), pago("q2", { descricao: "Teste", teste: true }), pago("ok", { descricao: "Contestação de saldo" })];
  const r = relatorioInconsistencias({ lancamentos: lanc, cobrancas: [{ id: "c1", cliente: "Cliente QA", status: "pendente", valor: 5 }], hoje });
  const itens = grupo(r, "possivel_teste").itens;
  assert.deepEqual(itens.map((x) => `${x.marcavel}:${x.id}`).sort(), ["cobranca:c1", "lancamento:q1"]);
});

test("relatório: reserva avulsa vencida é só informativa e conciliação segura aparece como 'parece já pago'", () => {
  const lanc = [E("r", { origem: "reserva", dataVencimento: "01/12/2026" }), E("t"), pago("p", { id: "p" })];
  const r = relatorioInconsistencias({ lancamentos: lanc, hoje });
  assert.equal(grupo(r, "reserva_sem_pagamento").severidade, "info");
  assert.deepEqual(grupo(r, "possivel_pago").itens.map((x) => x.id), ["t"]);
});

test("relatório vazio quando está tudo certo", () => {
  const r = relatorioInconsistencias({ lancamentos: [pago("ok")], hoje });
  assert.deepEqual(r.grupos, []);
  assert.equal(r.totalItens, 0);
});
