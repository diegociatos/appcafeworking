import { test } from "node:test";
import assert from "node:assert/strict";
import { linhasDeContas, resumoContas, parcelasDaConta, dataBRdeISO } from "../src/lib/contasPR.js";

const hoje = { ano: 2026, mes: 11, dia: 17, chave: 20261217 };
const c = (id, extra) => ({ id, tipo: "saida", status: "previsto", valor: 100, mes: 11, ano: 2026, descricao: id, ...extra });
const lista = [
  c("vencida", { dataVencimento: "10/12/2026" }),
  c("hoje", { dataVencimento: "17/12/2026" }),
  c("futura", { dataVencimento: "05/01/2027", mes: 11, ano: 2026 }),
  c("sem-data", { data: "—" }),
  c("antiga", { data: "20" }),
  c("paga", { status: "pago", dataVencimento: "01/12/2026" }),
  c("receber", { tipo: "entrada", dataVencimento: "02/12/2026" }),
];
const ids = (l) => l.map((x) => x.l.id);

test("só previstos do tipo pedido, por vencimento, com os sem data no fim", () => {
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "saida" }, hoje)), ["vencida", "hoje", "antiga", "futura", "sem-data"]);
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "entrada" }, hoje)), ["receber"]);
});

test("situação: não vence no próprio dia", () => {
  const por = Object.fromEntries(linhasDeContas(lista, { tipo: "saida" }, hoje).map((x) => [x.l.id, x.situacao]));
  assert.deepEqual(por, { vencida: "vencida", hoje: "hoje", antiga: "a_vencer", futura: "a_vencer", "sem-data": "sem_data" });
});

test("lançamento antigo com dia solto compõe o vencimento pela competência", () => {
  assert.equal(linhasDeContas(lista, { tipo: "saida" }, hoje).find((x) => x.l.id === "antiga").vencimento, "20/12/2026");
});

test("filtro de mês por vencimento e por competência", () => {
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "saida", mes: 0, ano: 2027, base: "vencimento" }, hoje)), ["futura"]);
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "saida", mes: 11, ano: 2026, base: "competencia" }, hoje)), ["vencida", "hoje", "antiga", "futura", "sem-data"]);
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "saida", mes: 0, ano: 2027, base: "competencia" }, hoje)), []);
});

test("filtro de situação e busca por nome do fornecedor", () => {
  assert.deepEqual(ids(linhasDeContas(lista, { tipo: "saida", situacao: "vencida" }, hoje)), ["vencida"]);
  const comF = [c("luz", { fornecedorId: "f1", dataVencimento: "20/12/2026" }), c("agua", { dataVencimento: "20/12/2026" })];
  assert.deepEqual(ids(linhasDeContas(comF, { tipo: "saida", busca: "cemig", nomes: { f1: "Cemig Distribuição" } }, hoje)), ["luz"]);
});

test("resumo soma por situação", () => {
  const r = resumoContas(linhasDeContas(lista, { tipo: "saida" }, hoje));
  assert.deepEqual(r, { total: 500, qtd: 5, vencido: 100, qtdVencido: 1, hoje: 100, qtdHoje: 1, aVencer: 200, semData: 100 });
});

test("o vencimento digitado vale, mesmo com competência em outro mês", () => {
  const [p] = parcelasDaConta({ dataVencimento: "15/01/2027", valor: 50, ano: 2026 }, [11]);
  assert.deepEqual([p.dataVencimento, p.data, p.mes, p.ano, p.status], ["15/01/2027", "15/01/2027", 11, 2026, "previsto"]);
});

test("recorrência anda o vencimento e a competência mês a mês, respeitando o fim do mês", () => {
  const ps = parcelasDaConta({ dataVencimento: "31/12/2026", valor: 50, ano: 2026 }, [11, 12, 13]);
  assert.deepEqual(ps.map((p) => [p.dataVencimento, p.mes, p.ano]), [["31/12/2026", 11, 2026], ["31/01/2027", 0, 2027], ["28/02/2027", 1, 2027]]);
});

test("com data de pagamento, só a primeira parcela nasce paga", () => {
  const ps = parcelasDaConta({ dataVencimento: "10/12/2026", dataPagamento: "09/12/2026", valor: 50, ano: 2026 }, [11, 12, 13]);
  assert.deepEqual(ps.map((p) => [p.status, p.dataPagamento]), [["pago", "09/12/2026"], ["previsto", ""], ["previsto", ""]]);
  assert.equal(ps[0].data, "09/12/2026");
  assert.equal(ps[1].data, "10/01/2027");
});

test("sem vencimento completo digitado, usa o dia informado dentro da competência", () => {
  assert.equal(parcelasDaConta({ diaVencimento: "8", valor: 50, ano: 2026 }, [11])[0].dataVencimento, "08/12/2026");
  assert.equal(parcelasDaConta({ valor: 50, ano: 2026 }, [11])[0].dataVencimento, "10/12/2026");
});

test("converte a data do seletor", () => {
  assert.equal(dataBRdeISO("2026-12-17"), "17/12/2026");
  assert.equal(dataBRdeISO(""), "");
});
