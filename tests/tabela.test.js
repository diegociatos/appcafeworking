import { test } from "node:test";
import assert from "node:assert/strict";
import { ordenar, proximaOrdem, paginar } from "../src/lib/tabela.js";

const colunas = {
  nome: { valor: (l) => l.nome },
  valor: { valor: (l) => l.valor, tipo: "numero" },
  data: { valor: (l) => l.data, tipo: "data" },
};
const nomes = (ls) => ls.map((l) => l.nome);

test("texto ignora acento e caixa e ordena números de forma natural", () => {
  const ls = [{ nome: "Sala 10" }, { nome: "ávila" }, { nome: "Sala 2" }, { nome: "Zeca" }, { nome: "abel" }];
  assert.deepEqual(nomes(ordenar(ls, "nome", "asc", colunas)), ["abel", "ávila", "Sala 2", "Sala 10", "Zeca"]);
  assert.deepEqual(nomes(ordenar(ls, "nome", "desc", colunas)), ["Zeca", "Sala 10", "Sala 2", "ávila", "abel"]);
});

test("número e data pelo valor, não pelo texto", () => {
  const ls = [{ nome: "a", valor: 100, data: "2026-12-02" }, { nome: "b", valor: 9, data: "2026-01-30" }, { nome: "c", valor: 1000, data: "2025-12-31" }];
  assert.deepEqual(nomes(ordenar(ls, "valor", "asc", colunas)), ["b", "a", "c"]);
  assert.deepEqual(nomes(ordenar(ls, "data", "desc", colunas)), ["a", "b", "c"]);
});

test("vazio vai para o fim nas duas direções e a ordem é estável", () => {
  const ls = [{ nome: "a", valor: null }, { nome: "b", valor: 5 }, { nome: "c", valor: 5 }, { nome: "d", valor: undefined }, { nome: "e", valor: 1 }];
  assert.deepEqual(nomes(ordenar(ls, "valor", "asc", colunas)), ["e", "b", "c", "a", "d"]);
  assert.deepEqual(nomes(ordenar(ls, "valor", "desc", colunas)), ["b", "c", "e", "a", "d"]);
});

test("não muta a lista e coluna desconhecida mantém a ordem", () => {
  const ls = [{ nome: "b" }, { nome: "a" }];
  ordenar(ls, "nome", "asc", colunas);
  assert.deepEqual(nomes(ls), ["b", "a"]);
  assert.equal(ordenar(ls, "xyz", "asc", colunas), ls);
});

test("clicar no cabeçalho: coluna nova começa crescente, a mesma alterna", () => {
  assert.deepEqual(proximaOrdem(null, "nome"), { coluna: "nome", direcao: "asc" });
  assert.deepEqual(proximaOrdem({ coluna: "nome", direcao: "asc" }, "nome"), { coluna: "nome", direcao: "desc" });
  assert.deepEqual(proximaOrdem({ coluna: "nome", direcao: "desc" }, "valor"), { coluna: "valor", direcao: "asc" });
});

test("paginar: fatia, totais e página corrigida quando a lista encolhe", () => {
  const ls = Array.from({ length: 60 }, (_, i) => i);
  const p2 = paginar(ls, 2, 25);
  assert.deepEqual([p2.itens[0], p2.itens.length, p2.paginas, p2.de, p2.ate, p2.total], [25, 25, 3, 26, 50, 60]);
  assert.equal(paginar(ls, 3, 25).itens.length, 10);
  const encolheu = paginar(ls.slice(0, 10), 3, 25);
  assert.deepEqual([encolheu.pagina, encolheu.itens.length], [1, 10]);
  assert.deepEqual(paginar([], 1, 25), { itens: [], pagina: 1, paginas: 1, total: 0, de: 0, ate: 0 });
  assert.equal(paginar(ls, 0, 25).pagina, 1);
  assert.equal(paginar(ls, 1, 0).itens.length, 25, "tamanho inválido volta ao padrão");
});
