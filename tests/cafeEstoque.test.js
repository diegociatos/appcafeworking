import { test } from "node:test";
import assert from "node:assert/strict";
import { consumoDoPedido, baixarEstoque, cmvDoConsumo, alertasDeEstoque } from "../src/lib/cafeEstoque.js";

const CAT = [
  { id: "p1", tipo: "produto", unidadeId: "u1", nome: "Cappuccino", ficha: [{ nome: "Café", qtd: 0.02 }, { nome: "Leite", qtd: 0.15 }, { nome: "Copo", qtd: 1 }] },
  { id: "p2", tipo: "produto", unidadeId: "u1", nome: "Água" },
  { id: "p3", tipo: "produto", unidadeId: "u2", nome: "Cappuccino", ficha: [{ nome: "Outro", qtd: 9 }] },
];
const EST = [
  { id: "e1", unidadeId: "u1", nome: "Café", quantidade: 1, estoqueMinimo: 0.5, custo: 100 },
  { id: "e2", unidadeId: "u1", nome: "Leite", quantidade: 10, estoqueMinimo: 2, custo: 5 },
  { id: "e3", unidadeId: "u1", nome: "Copo", quantidade: 100, estoqueMinimo: 20, custo: 0.2 },
  { id: "e4", unidadeId: "u1", nome: "Água", quantidade: 3, estoqueMinimo: 5, custo: 1 },
  { id: "e5", unidadeId: "u2", nome: "Café", quantidade: 7, estoqueMinimo: 1, custo: 100 },
];

test("com ficha baixa os insumos; sem ficha baixa o próprio produto; ficha de outra unidade não vale", () => {
  const c = consumoDoPedido([{ nome: "Cappuccino", q: 2 }, { nome: "Água", q: 1 }], CAT, "u1");
  assert.deepEqual(c, { "Café": 0.04, "Leite": 0.3, "Copo": 2, "Água": 1 });
});

test("a baixa pode deixar o estoque negativo (venda não é barrada) e não mexe em outra unidade", () => {
  const novo = baixarEstoque(EST, "u1", { "Café": 1.5 });
  assert.equal(novo.find((e) => e.id === "e1").quantidade, -0.5);
  assert.equal(novo.find((e) => e.id === "e5").quantidade, 7, "outra unidade intacta");
  assert.equal(EST[0].quantidade, 1, "não muta o original");
});

test("sem erro de ponto flutuante na baixa", () => {
  const novo = baixarEstoque([{ id: "x", unidadeId: "u1", nome: "A", quantidade: 0.3 }], "u1", { A: 0.1 });
  assert.equal(novo[0].quantidade, 0.2);
});

test("CMV pelo custo dos insumos; insumo desconhecido não entra", () => {
  const cmv = cmvDoConsumo(EST, "u1", { "Café": 0.04, "Leite": 0.3, "Fantasma": 5 });
  assert.equal(Math.round(cmv * 100) / 100, 5.5);
  assert.equal(cmvDoConsumo(EST, "u1", { Fantasma: 5 }), 0);
});

test("alertas: negativo, abaixo do mínimo e produto sem custo (CMV não calculado)", () => {
  const baixado = baixarEstoque(EST, "u1", { "Café": 1.5 });
  const a = alertasDeEstoque(baixado, "u1", CAT);
  assert.deepEqual(a.negativos.map((e) => e.nome), ["Café"]);
  assert.deepEqual(a.abaixoMinimo.map((e) => e.nome), ["Água"], "negativo não conta duas vezes");
  assert.deepEqual(a.semCmv.map((p) => p.nome), ["Água"]);
});
