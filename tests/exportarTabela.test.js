import { test } from "node:test";
import assert from "node:assert/strict";
import { csvDe } from "../src/lib/exportarTabela.js";

const COLS = [
  { titulo: "Nome", valor: (l) => l.nome },
  { titulo: "Valor", valor: (l) => l.valor, tipo: "dinheiro" },
];

test("CSV com BOM, cabeçalho, linhas CRLF e dinheiro com vírgula", () => {
  const csv = csvDe(COLS, [{ nome: "Ana", valor: 1234.5 }, { nome: "Beto", valor: 0 }]);
  assert.equal(csv, "\uFEFFNome;Valor\r\nAna;1234,50\r\nBeto;0,00");
});

test("escape de ; aspas e quebra de linha", () => {
  const csv = csvDe([{ titulo: "T", valor: (l) => l }], ['a;b', 'diz "oi"', "x\ny"]);
  assert.ok(csv.includes('"a;b"'));
  assert.ok(csv.includes('"diz ""oi"""'));
  assert.ok(csv.includes('"x\ny"'));
});

test("célula que começa com = + @ - vira texto (Excel não executa fórmula); número negativo passa", () => {
  const csv = csvDe([{ titulo: "T", valor: (l) => l }], ["=1+1", "+cmd", "@soma", "-cmd", "-12,50"]);
  const linhas = csv.split("\r\n").slice(1);
  assert.deepEqual(linhas, ["'=1+1", "'+cmd", "'@soma", "'-cmd", "-12,50"]);
});

test("valores vazios e dinheiro ausente ficam em branco; lista vazia só tem cabeçalho", () => {
  const csv = csvDe(COLS, [{ nome: null, valor: null }, { nome: "X", valor: "" }]);
  assert.deepEqual(csv.split("\r\n").slice(1), [";", "X;"]);
  assert.equal(csvDe(COLS, []), "\uFEFFNome;Valor");
});
