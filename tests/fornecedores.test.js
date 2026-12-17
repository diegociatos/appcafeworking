import { test } from "node:test";
import assert from "node:assert/strict";
import { validarFornecedor, filtrarFornecedores, fornecedorDuplicado } from "../src/lib/fornecedores.js";

const lista = [
  { id: "1", nome: "Cemig Distribuição", documento: "06.981.180/0001-16", email: "conta@cemig.exemplo" },
  { id: "2", nome: "Padaria São José", documento: "", email: "" },
  { id: "3", nome: "Ana Limpeza", documento: "123.456.789-09", email: "ana@exemplo.com" },
];

test("nome é o único campo obrigatório e sai aparado", () => {
  assert.equal(validarFornecedor({ nome: "   " }).ok, false);
  const r = validarFornecedor({ nome: "  Cemig  ", pix: " chave " });
  assert.deepEqual([r.ok, r.dados.nome, r.dados.pix], [true, "Cemig", "chave"]);
});

test("busca por nome sem acento, por documento com ou sem pontuação e por e-mail", () => {
  assert.deepEqual(filtrarFornecedores(lista, "sao jose").map((f) => f.id), ["2"]);
  assert.deepEqual(filtrarFornecedores(lista, "06981180").map((f) => f.id), ["1"]);
  assert.deepEqual(filtrarFornecedores(lista, "123.456").map((f) => f.id), ["3"]);
  assert.deepEqual(filtrarFornecedores(lista, "ana@").map((f) => f.id), ["3"]);
});

test("sem busca devolve todos em ordem alfabética", () => {
  assert.deepEqual(filtrarFornecedores(lista, "").map((f) => f.nome), ["Ana Limpeza", "Cemig Distribuição", "Padaria São José"]);
});

test("acusa duplicado pelo documento ou pelo nome, ignorando o próprio cadastro", () => {
  assert.equal(fornecedorDuplicado(lista, { nome: "Outro nome", documento: "06981180000116" })?.id, "1");
  assert.equal(fornecedorDuplicado(lista, { nome: "padaria sao jose" })?.id, "2");
  assert.equal(fornecedorDuplicado(lista, { id: "2", nome: "Padaria São José" }), null);
  assert.equal(fornecedorDuplicado(lista, { nome: "Novo" }), null);
});
