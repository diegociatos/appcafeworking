import test from "node:test";
import assert from "node:assert/strict";
import { listarClientes } from "../src/lib/clientesLista.js";

const clientes = [
  { id: 1, nome: "Zélia Contabilidade", cnpj: "12.345.678/0001-90", vinculo: "contrato", plano: "Sala Privativa", desde: "2025-03-10" },
  { id: 2, nome: "álvaro Silva", cnpj: "123.456.789-09", vinculo: "avulso", desde: "2026-01-05", email: "alvaro@exemplo.com" },
  { id: 3, nome: "Marina Souza ME", cnpj: "98.765.432/0001-10", vinculo: "contrato", plano: "Endereço Fiscal", desde: "2024-11-20" },
  { id: 4, nome: "Sem Data Ltda", vinculo: "contrato" },
];
const nomes = (l) => l.map((c) => c.nome);

test("sem filtro: todos, por nome A–Z sem acento", () => {
  assert.deepEqual(nomes(listarClientes(clientes)), ["álvaro Silva", "Marina Souza ME", "Sem Data Ltda", "Zélia Contabilidade"]);
});

test("ordem Z–A inverte", () => {
  assert.equal(nomes(listarClientes(clientes, { ordem: "nome_desc" }))[0], "Zélia Contabilidade");
});

test("mais recentes primeiro; quem não tem data fica no fim nas duas direções", () => {
  assert.deepEqual(nomes(listarClientes(clientes, { ordem: "desde_desc" })), ["álvaro Silva", "Zélia Contabilidade", "Marina Souza ME", "Sem Data Ltda"]);
  assert.deepEqual(nomes(listarClientes(clientes, { ordem: "desde_asc" })), ["Marina Souza ME", "Zélia Contabilidade", "álvaro Silva", "Sem Data Ltda"]);
});

test("vínculo: avulsos e com contrato", () => {
  assert.deepEqual(nomes(listarClientes(clientes, { vinculo: "avulso" })), ["álvaro Silva"]);
  assert.equal(listarClientes(clientes, { vinculo: "contrato" }).length, 3);
});

test("busca ignora acento e caixa; acha por plano e e-mail", () => {
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "ALVARO" })), ["álvaro Silva"]);
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "zelia" })), ["Zélia Contabilidade"]);
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "endereco fiscal" })), ["Marina Souza ME"]);
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "alvaro@exemplo" })), ["álvaro Silva"]);
});

test("busca por CNPJ/CPF com ou sem pontuação", () => {
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "12345678000190" })), ["Zélia Contabilidade"]);
  assert.deepEqual(nomes(listarClientes(clientes, { busca: "123.456.789" })), ["álvaro Silva"]);
});

test("busca e vínculo combinam; ordem desconhecida cai no padrão; entrada vazia não quebra", () => {
  assert.deepEqual(listarClientes(clientes, { busca: "silva", vinculo: "contrato" }), []);
  assert.equal(nomes(listarClientes(clientes, { ordem: "inexistente" }))[0], "álvaro Silva");
  assert.deepEqual(listarClientes(null), []);
});
