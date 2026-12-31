import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarGlobal, pontuar } from "../src/lib/buscaGlobal.js";

const dados = {
  clientes: [
    { id: "c1", nome: "João Ávila Advocacia", cnpj: "11.222.333/0001-44", unidadeId: "u1" },
    { id: "c2", nome: "Maria Souza", documento: "123.456.789-09", unidadeId: "u1" },
  ],
  contratos: [{ id: "ct1", cliente: "João Ávila Advocacia", documento: "11.222.333/0001-44", plano: "Sala Privativa", status: "ativo", unidadeId: "u1" }],
  boletos: [{ id: "b1", sacado: "João Ávila Advocacia", sacadoDocumento: "11222333000144", valor: 450, vencimento: "2026-12-10", status: "registrado", unidadeId: "u1", linhaDigitavel: "00190.12345" }],
  cobrancas: [
    { id: "a1", cliente: "Maria Souza", documento: "12345678909", valor: 90, vencimento: "2026-12-12", status: "pendente", unidadeId: "u1", teste: false },
    { id: "a2", cliente: "QA Maria Teste", documento: "", valor: 119, vencimento: "2026-12-12", status: "vencido", unidadeId: "u1", teste: true },
  ],
  notas: [{ id: "n1", numero: "77", tomador: "João Ávila Advocacia", tomadorDoc: "11.222.333/0001-44", valor: 450, status: "autorizada", unidadeId: "u1" }],
  salas: [{ id: "s1", nome: "Sala Master", tipo: "reunião", unidadeId: "u1" }],
  leads: [{ id: "l1", nome: "Pedro", empresa: "Ávila Tech", interesse: "Coworking", unidadeId: "u1" }],
  pedidos: [], unidades: [{ id: "u1", nome: "Luxemburgo", endereco: "Rua Guaicuí, 715" }],
};
const tipos = (g) => g.map((x) => x.tipo);

test("ignora acento e maiúscula e exige todas as palavras", () => {
  assert.deepEqual(tipos(buscarGlobal("joao avila", dados)), ["cliente", "contrato", "titulo", "nota", "lead"].filter((t) => t !== "lead"));
  assert.equal(buscarGlobal("JOAO XYZ", dados).length, 0);
});

test("documento acha com ou sem pontuação, em cliente, contrato, boleto e nota", () => {
  for (const q of ["11.222.333/0001-44", "11222333000144", "2223330001"]) {
    assert.deepEqual(tipos(buscarGlobal(q, dados)), ["cliente", "contrato", "titulo", "nota"], q);
  }
  assert.deepEqual(tipos(buscarGlobal("12345678909", dados)), ["cliente", "titulo"]);
});

test("menos de 2 letras não busca; número curto não vira CPF", () => {
  assert.deepEqual(buscarGlobal("a", dados), []);
  assert.equal(pontuar("123", ["Fulano"], ["123.456.789-09"]), 0);
});

test("cobrança de teste (QA) não aparece", () => {
  const titulos = buscarGlobal("maria", dados).find((g) => g.tipo === "titulo");
  assert.deepEqual(titulos.itens.map((i) => i.id), ["c:a1"]);
});

test("cada resultado diz a tela e a aba do Financeiro", () => {
  const g = buscarGlobal("avila", dados);
  const por = Object.fromEntries(g.map((x) => [x.tipo, x.itens[0]]));
  assert.deepEqual([por.contrato.page, por.contrato.finTab], ["financeiro", "contratos"]);
  assert.deepEqual([por.titulo.page, por.titulo.finTab], ["financeiro", "faturamento"]);
  assert.equal(por.nota.page, "notafiscal");
  assert.equal(por.cliente.finTab, undefined);
});

test("perfil sem acesso não vê o grupo nem os dados de contrato e financeiro", () => {
  const recepcao = {
    pagina: (p) => p !== "financeiro" && p !== "notafiscal",
    entidade: (e) => e !== "contratos",
  };
  assert.deepEqual(tipos(buscarGlobal("avila", dados, { pode: recepcao })), ["cliente", "lead"]);
  const semContratos = { pagina: () => true, entidade: (e) => e !== "contratos" };
  assert.equal(tipos(buscarGlobal("avila", dados, { pode: semContratos })).includes("contrato"), false);
  assert.equal(tipos(buscarGlobal("avila", dados, { pode: semContratos })).includes("titulo"), true);
});

test("nome começando pela busca vem antes; limite por grupo", () => {
  const muitos = { clientes: Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, nome: i === 8 ? "Zeca Silva" : `Ana Silva ${i}` })) };
  const [g] = buscarGlobal("silva", muitos);
  assert.equal(g.itens.length, 5);
  const [h] = buscarGlobal("zeca", muitos);
  assert.equal(h.itens[0].titulo, "Zeca Silva");
  assert.equal(buscarGlobal("ana", muitos)[0].itens[0].titulo.startsWith("Ana"), true);
});

test("lista ausente não quebra", () => {
  assert.deepEqual(buscarGlobal("qualquer", {}), []);
});
