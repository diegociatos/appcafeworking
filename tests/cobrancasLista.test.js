import test from "node:test";
import assert from "node:assert/strict";
import { listarCobrancas } from "../src/lib/cobrancasLista.js";

const cobs = [
  { id: "a", cliente: "Zélia Contabilidade", documento: "12.345.678/0001-90", descricao: "Day pass", valor: 50, vencimento: "2026-12-10", status: "pago" },
  { id: "b", cliente: "Álvaro Silva", documento: "123.456.789-09", descricao: "Plano mensal", valor: 300, vencimento: "2026-11-05T00:00:00", status: "vencido" },
  { id: "c", cliente: "Marina Souza", documento: "", descricao: "Sala de reunião", valor: 120, vencimento: "2026-12-20", status: "pendente" },
  { id: "d", cliente: "Sem Vencimento", valor: 10, status: "pendente" },
];
const ids = (l) => l.map((c) => c.id);

test("sem filtro mantém a ordem recebida (mais recentes primeiro)", () => {
  assert.deepEqual(ids(listarCobrancas(cobs)), ["a", "b", "c", "d"]);
});

test("situação, busca sem acento e CPF/CNPJ com ou sem pontuação", () => {
  assert.deepEqual(ids(listarCobrancas(cobs, { status: "pendente" })), ["c", "d"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { busca: "alvaro" })), ["b"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { busca: "sala reuniao" })), ["c"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { busca: "12345678000190" })), ["a"]);
});

test("período de vencimento é inclusivo e aceita data com hora", () => {
  assert.deepEqual(ids(listarCobrancas(cobs, { venDe: "2026-11-05", venAte: "2026-12-10" })), ["a", "b"]);
});

test("ordens: vencimento, valor e cliente; sem vencimento vai para o fim", () => {
  assert.deepEqual(ids(listarCobrancas(cobs, { ordem: "venc_asc" })), ["b", "a", "c", "d"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { ordem: "venc_desc" })), ["c", "a", "b", "d"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { ordem: "valor_desc" })), ["b", "c", "a", "d"]);
  assert.deepEqual(ids(listarCobrancas(cobs, { ordem: "cliente_asc" })), ["b", "c", "d", "a"]);
});

test("entrada vazia ou ordem desconhecida não quebra", () => {
  assert.deepEqual(listarCobrancas(null), []);
  assert.deepEqual(ids(listarCobrancas(cobs, { ordem: "xyz" })), ["a", "b", "c", "d"]);
});
