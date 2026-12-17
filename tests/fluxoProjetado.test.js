import { test } from "node:test";
import assert from "node:assert/strict";
import { projetarFluxo } from "../src/lib/fluxoProjetado.js";

const hoje = { ano: 2026, mes: 11, dia: 17, chave: 20261217 };
const l = (id, tipo, valor, venc, extra = {}) => ({ id, tipo, valor, status: "previsto", contaId: "a", dataVencimento: venc, mes: 11, ano: 2026, ...extra });
const lista = [
  l("aluguel", "saida", 300, "20/12/2026"),
  l("mensalidade", "entrada", 500, "18/12/2026"),
  l("janeiro", "entrada", 200, "10/01/2027"),
  l("atrasada", "entrada", 999, "01/12/2026"),
  l("atrasada-s", "saida", 50, "16/12/2026"),
  l("outra-conta", "saida", 70, "19/12/2026", { contaId: "b" }),
  l("paga", "entrada", 800, "19/12/2026", { status: "pago" }),
  l("sem-data", "entrada", 40, ""),
];
const rodar = (extra = {}) => projetarFluxo(lista, { de: "2026-12-17", ate: "2026-12-31", saldoBase: 1000, hoje, ...extra });

test("só previstos do período, em ordem de vencimento, com saldo corrido", () => {
  const r = rodar();
  assert.deepEqual(r.linhas.map((x) => [x.l.id, x.saldo]), [["mensalidade", 1500], ["outra-conta", 1430], ["aluguel", 1130]]);
  assert.equal(r.saldoFim, 1130);
});

test("o que já venceu fica fora do saldo e aparece em separado", () => {
  assert.deepEqual(rodar().emAtraso, { entradas: 999, saidas: 50, qtd: 2 });
});

test("período que começa depois de hoje parte do saldo já projetado até lá", () => {
  const r = rodar({ de: "2027-01-01", ate: "2027-01-31" });
  assert.equal(r.saldoAbertura, 1130);
  assert.deepEqual(r.linhas.map((x) => [x.l.id, x.saldo]), [["janeiro", 1330]]);
});

test("período que começa antes de hoje não traz o passado de volta", () => {
  assert.deepEqual(rodar({ de: "2026-12-01" }).linhas.map((x) => x.l.id), ["mensalidade", "outra-conta", "aluguel"]);
});

test("filtra pelas contas pedidas", () => {
  assert.deepEqual(rodar({ idsContas: new Set(["b"]), saldoBase: 100 }).linhas.map((x) => [x.l.id, x.saldo]), [["outra-conta", 30]]);
});

test("reserva ainda não paga não entra, nem como previsto nem como atraso", () => {
  const reservas = [l("r1", "entrada", 300, "28/12/2026", { origem: "reserva" }), l("r2", "entrada", 500, "10/11/2026", { origem: "reserva" })];
  const r = projetarFluxo(reservas, { de: "2026-12-17", ate: "2026-12-31", saldoBase: 1000, hoje });
  assert.deepEqual([r.linhas.length, r.saldoFim, r.emAtraso.qtd], [0, 1000, 0]);
});

test("título sem vencimento é contado, não projetado", () => {
  assert.equal(rodar().semData, 1);
});

test("no mesmo dia as entradas vêm antes das saídas e os centavos fecham", () => {
  const r = projetarFluxo([l("s", "saida", 0.2, "20/12/2026"), l("e", "entrada", 0.1, "20/12/2026")], { de: "2026-12-17", ate: "2026-12-31", saldoBase: 0.2, hoje });
  assert.deepEqual(r.linhas.map((x) => [x.l.id, x.saldo]), [["e", 0.3], ["s", 0.1]]);
});
