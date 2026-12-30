import { test } from "node:test";
import assert from "node:assert/strict";
import { movimentoDoPeriodo, inadimplencia, chaveDoCliente, ehOperacional } from "../src/lib/indicadores.js";
import { resumoRecebiveis } from "../src/lib/financeiro.js";
import { linhasDeContas } from "../src/lib/contasPR.js";

const hoje = { ano: 2026, mes: 11, dia: 30, chave: 20261230 };
const L = (id, extra) => ({ id, tipo: "entrada", status: "pago", valor: 100, mes: 11, ano: 2026, categoria: "Receita Operacional Bruta", ...extra });

// --- movimento: um filtro só, regime dito -----------------------------------

test("caixa: conta pelo dia do pagamento, não pelo mês de competência", () => {
  const lista = [
    L("nov-pago-dez", { mes: 10, data: "25/11/2026", dataPagamento: "03/12/2026", valor: 300 }), // competência nov, caixa dez
    L("dez-pago-jan", { data: "20/12/2026", dataPagamento: "05/01/2027", valor: 50 }),           // competência dez, caixa jan
    L("dez-pago-dez", { data: "10/12/2026", dataPagamento: "10/12/2026", valor: 200 }),
  ];
  const caixa = movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "caixa" });
  assert.equal(caixa.entradas, 500);
  const comp = movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "competencia" });
  assert.equal(comp.entradas, 250);
});

test("transferência, aporte e dividendo ficam fora nos dois regimes (um filtro só)", () => {
  const lista = [
    L("receita", { data: "10/12/2026", dataPagamento: "10/12/2026", valor: 100 }),
    L("transf", { transferenciaId: "t1", categoria: "Conta Movimentação", data: "10/12/2026", dataPagamento: "10/12/2026", valor: 999 }),
    L("transf-sem-categoria", { transferenciaId: "t2", categoria: "Outros", data: "10/12/2026", dataPagamento: "10/12/2026", valor: 888 }),
    L("dividendo", { categoria: "Investimentos/Dividendos", data: "10/12/2026", dataPagamento: "10/12/2026", valor: 777 }),
  ];
  for (const regime of ["caixa", "competencia"]) {
    assert.equal(movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime }).entradas, 100, regime);
  }
  assert.equal(ehOperacional(lista[1]), false);
  assert.equal(ehOperacional(lista[2]), false);
  assert.equal(ehOperacional(lista[3]), false);
  assert.equal(ehOperacional(lista[0]), true);
});

test("competência com previsto soma realizado + provisionado, sem contar o conciliado", () => {
  const lista = [
    L("pago", { valor: 100 }),
    L("previsto", { status: "previsto", valor: 40 }),
    L("conciliado", { status: "conciliado", valor: 40 }), // já satisfeito por outro pagamento
    L("saida", { tipo: "saida", status: "previsto", valor: 30 }),
  ];
  const so = movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "competencia" });
  assert.equal(so.entradas, 100);
  const com = movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "competencia", incluirPrevisto: true });
  assert.equal(com.entradas, 140);
  assert.equal(com.saidas, 30);
  assert.equal(com.resultado, 110);
});

test("devolve os itens que compõem o valor (para o clique abrir os lançamentos)", () => {
  const lista = [L("a", { data: "10/12/2026", dataPagamento: "10/12/2026" }), L("b", { tipo: "saida", data: "11/12/2026", dataPagamento: "11/12/2026", valor: 30 })];
  const r = movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "caixa" });
  assert.deepEqual(r.itensEntrada.map((l) => l.id), ["a"]);
  assert.deepEqual(r.itensSaida.map((l) => l.id), ["b"]);
  assert.equal(r.resultado, 70);
});

test("soma em centavos, sem sobra de ponto flutuante", () => {
  const lista = [0.1, 0.2].map((v, i) => L("x" + i, { valor: v, data: "10/12/2026", dataPagamento: "10/12/2026" }));
  assert.equal(movimentoDoPeriodo(lista, { ano: 2026, mes: 11, regime: "caixa" }).entradas, 0.3);
});

// --- inadimplência: cliente distinto, título sem cliente à parte ------------

const prev = (id, extra) => L(id, { status: "previsto", dataVencimento: "05/12/2026", ...extra });

test("título sem cliente não vira cliente: 44 clientes + 10 sem cliente = 44, não 54", () => {
  const lista = [];
  for (let i = 0; i < 44; i++) lista.push(prev("c" + i, { clienteId: "cli" + i }));
  for (let i = 0; i < 10; i++) lista.push(prev("s" + i));
  const venc = resumoRecebiveis(lista, hoje).itens.filter((x) => x.classe === "vencido");
  const r = inadimplencia(venc);
  assert.equal(r.clientes, 44);
  assert.equal(r.titulos, 54);
  assert.equal(r.titulosSemCliente, 10);
  assert.equal(r.valorSemCliente, 1000);
  assert.equal(r.total, 5400);
});

test("mesmo cliente com vários títulos conta uma vez; sem id, vale o nome", () => {
  const venc = resumoRecebiveis([
    prev("a", { clienteId: "x" }), prev("b", { clienteId: "x" }),
    prev("c", { clienteNome: "Maria  Souza" }), prev("d", { clienteNome: "maria souza" }),
  ], hoje).itens;
  const r = inadimplencia(venc);
  assert.equal(r.clientes, 2);
  assert.equal(r.titulosSemCliente, 0);
  assert.equal(chaveDoCliente({}), null);
});

// --- Contas a Receber e Inadimplência contam os mesmos títulos --------------

test("reserva avulsa não paga não é título vencido em Contas a Receber nem na Inadimplência", () => {
  const lista = [
    prev("mensalidade", { clienteId: "x" }),
    prev("reserva", { origem: "reserva", clienteId: "y" }),
  ];
  const inad = resumoRecebiveis(lista, hoje).itens.filter((x) => x.classe === "vencido").map((x) => x.l.id);
  const receber = linhasDeContas(lista, { tipo: "entrada", situacao: "vencida" }, hoje).map((x) => x.l.id);
  assert.deepEqual(inad, ["mensalidade"]);
  assert.deepEqual(receber, ["mensalidade"]);
});

test("Contas a Pagar não é afetada pela regra da reserva", () => {
  const lista = [{ id: "p", tipo: "saida", status: "previsto", valor: 10, mes: 11, ano: 2026, dataVencimento: "05/12/2026", origem: "reserva" }];
  assert.equal(linhasDeContas(lista, { tipo: "saida" }, hoje).length, 1);
});
