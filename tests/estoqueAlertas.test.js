import test from "node:test";
import assert from "node:assert/strict";
import { estoqueBaixo, TIPOS_DA_CAFETERIA, tipoDoItem, grupoDoItem } from "../src/lib/estoqueAlertas.js";

const itens = [
  { id: "a", unidadeId: "u1", nome: "Café em grão", tipo: "insumo", quantidade: 1, estoqueMinimo: 5 },
  { id: "b", unidadeId: "u1", nome: "Água mineral", tipo: "revenda", quantidade: 5, estoqueMinimo: 5 },
  { id: "c", unidadeId: "u1", nome: "Papel higiênico", tipo: "uso", quantidade: 0, estoqueMinimo: 10 },
  { id: "d", unidadeId: "u1", nome: "Sem tipo (legado)", quantidade: 0, estoqueMinimo: 2 },
  { id: "e", unidadeId: "u1", nome: "Leite", tipo: "insumo", quantidade: 20, estoqueMinimo: 5 },
  { id: "f", unidadeId: "u2", nome: "Outra unidade", tipo: "insumo", quantidade: 0, estoqueMinimo: 5 },
];

test("sem filtro de tipo: todos os tipos da unidade, como antes", () => {
  assert.deepEqual(estoqueBaixo(itens, "u1").map((i) => i.id), ["a", "b", "c", "d"]);
});

test("PDV da cafeteria: uso interno (e item legado sem tipo) não alerta", () => {
  assert.deepEqual(estoqueBaixo(itens, "u1", TIPOS_DA_CAFETERIA).map((i) => i.id), ["a", "b"]);
});

test("só uso interno: inclui o item legado sem tipo", () => {
  assert.deepEqual(estoqueBaixo(itens, "u1", ["uso"]).map((i) => i.id), ["c", "d"]);
  assert.equal(tipoDoItem({}), "uso");
});

test("não mistura unidades e tolera lista vazia", () => {
  assert.deepEqual(estoqueBaixo(itens, "u2").map((i) => i.id), ["f"]);
  assert.deepEqual(estoqueBaixo(undefined, "u1"), []);
});
test("grupos de estoque: limpeza e administrativo saem do uso interno pela categoria", () => {
  assert.equal(grupoDoItem({ tipo: "insumo", categoria: "Limpeza" }), "insumo");
  assert.equal(grupoDoItem({ tipo: "revenda" }), "revenda");
  assert.equal(grupoDoItem({ tipo: "uso", categoria: "Limpeza" }), "limpeza");
  assert.equal(grupoDoItem({ tipo: "uso", categoria: "Escritório" }), "administrativo");
  assert.equal(grupoDoItem({ tipo: "uso", categoria: "Papelaria" }), "administrativo");
  assert.equal(grupoDoItem({ tipo: "uso", categoria: "Suprimento" }), "uso");
  assert.equal(grupoDoItem({}), "uso");
});