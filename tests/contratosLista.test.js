import test from "node:test";
import assert from "node:assert/strict";
import { listarContratos, situacaoDoContrato } from "../src/lib/contratosLista.js";

const contratos = [
  { id: 1, cliente: "Zélia Contabilidade", plano: "Sala Privativa", valorMensal: 2890, status: "ativo", fim: 30 },
  { id: 2, cliente: "álvaro Silva", plano: "Endereço Fiscal", valorMensal: 119, status: "ativo", fim: 10 },
  { id: 3, cliente: "Marina Souza", plano: "Estação", valorMensal: 600, status: "encerrado", fim: 5 },
  { id: 4, cliente: "Beta Ltda", plano: "Estação", valorMensal: 600, status: "ativo", fim: 8 },
];
const ctx = { venceuIds: new Set([4]), compFim: (c) => c.fim };
const ids = (l) => l.map((c) => c.id);

test("situação: ativo, a renovar e encerrado", () => {
  assert.equal(situacaoDoContrato(contratos[0], ctx.venceuIds), "ativo");
  assert.equal(situacaoDoContrato(contratos[3], ctx.venceuIds), "renovar");
  assert.equal(situacaoDoContrato(contratos[2], ctx.venceuIds), "encerrado");
  assert.deepEqual(ids(listarContratos(contratos, { situacao: "ativo" }, ctx)), [1, 2]);
  assert.deepEqual(ids(listarContratos(contratos, { situacao: "renovar" }, ctx)), [4]);
  assert.deepEqual(ids(listarContratos(contratos, { situacao: "encerrado" }, ctx)), [3]);
});

test("busca sem acento por cliente ou plano", () => {
  assert.deepEqual(ids(listarContratos(contratos, { busca: "alvaro" }, ctx)), [2]);
  assert.deepEqual(ids(listarContratos(contratos, { busca: "estacao" }, ctx)), [3, 4]);
});

test("ordens: padrão mantém cadastro; cliente, fim e valor", () => {
  assert.deepEqual(ids(listarContratos(contratos, {}, ctx)), [1, 2, 3, 4]);
  assert.deepEqual(ids(listarContratos(contratos, { ordem: "cliente_asc" }, ctx)), [2, 4, 3, 1]);
  assert.deepEqual(ids(listarContratos(contratos, { ordem: "fim_asc" }, ctx)), [3, 4, 2, 1]);
  assert.deepEqual(ids(listarContratos(contratos, { ordem: "valor_desc" }, ctx)), [1, 3, 4, 2]);
});

test("entrada vazia não quebra", () => {
  assert.deepEqual(listarContratos(null), []);
  assert.deepEqual(ids(listarContratos(contratos, { ordem: "xyz" }, ctx)), [1, 2, 3, 4]);
});
