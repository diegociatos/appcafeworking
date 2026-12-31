import test from "node:test";
import assert from "node:assert/strict";
import { linhasVerticalDre, linhasMensalDre } from "../src/lib/dreExport.js";

const vazio = () => ({ total: 0, cats: {} });
const dre = {
  sec: {
    receita_bruta: { total: 1000, cats: { Aluguel: { total: 700, subs: { Sala: 500, Estação: 200 } }, Café: { total: 300, subs: { "—": 300 } } } },
    tributos: { total: 60, cats: { ISS: { total: 60, subs: { "—": 60 } } } },
    custo_direto: vazio(),
    despesa_operacional: { total: 400, cats: { Pessoal: { total: 400, subs: { Salários: 400 } } } },
    investimentos: vazio(),
    movimentacao: { total: -50, cats: { Aplicação: { total: -50, subs: { CDB: -50 } } } },
  },
  rb: 1000, trib: 60, recLiq: 940, cd: 0, lucroBruto: 940, dop: 400, lucroLiq: 540, inv: 0, mov: -50,
};

test("vertical: seções, categorias e subcategorias com sinal da tela", () => {
  const l = linhasVerticalDre(dre);
  assert.deepEqual(l[0], { nivel: 0, conta: "Receita Operacional Bruta", valor: 1000 });
  assert.deepEqual(l[1], { nivel: 1, conta: "Aluguel", valor: 700 });
  assert.deepEqual(l[2], { nivel: 2, conta: "Sala", valor: 500 });
  const trib = l.find((x) => x.conta === "(−) Tributos");
  assert.equal(trib.valor, -60);
  assert.equal(l.find((x) => x.conta === "ISS").valor, -60);
  assert.equal(l.find((x) => x.conta === "= Receita Líquida").valor, 940);
  assert.equal(l.find((x) => x.conta === "= Lucro Líquido").valor, 540);
  assert.equal(l.at(-1).conta, "Margem líquida (%)");
  assert.equal(l.at(-1).valor, 54);
});

test("vertical: movimentação mantém o sinal original", () => {
  const l = linhasVerticalDre(dre);
  assert.equal(l.find((x) => x.conta.startsWith("Conta Movimentação")).valor, -50);
  assert.equal(l.find((x) => x.conta === "CDB").valor, -50);
});

test("vertical: sem receita a margem é zero e não quebra", () => {
  const zero = { sec: Object.fromEntries(Object.keys(dre.sec).map((k) => [k, vazio()])), rb: 0, trib: 0, recLiq: 0, cd: 0, lucroBruto: 0, dop: 0, lucroLiq: 0, inv: 0, mov: 0 };
  assert.equal(linhasVerticalDre(zero).at(-1).valor, 0);
});

test("mensal: 12 meses e total por conta, deduções negativas", () => {
  const meses = Array.from({ length: 12 }, (_, i) => ({ ...dre, rb: i === 0 ? 1000 : 0, trib: i === 0 ? 60 : 0, recLiq: i === 0 ? 940 : 0, cd: 0, lucroBruto: 0, dop: 0, lucroLiq: 0, inv: 0, mov: 0 }));
  const l = linhasMensalDre(meses, dre);
  assert.equal(l.length, 9);
  assert.equal(l[0].meses.length, 12);
  assert.equal(l[0].meses[0], 1000);
  assert.equal(l[1].meses[0], -60);
  assert.equal(l[1].total, -60);
  assert.equal(l[6].total, 540);
});
