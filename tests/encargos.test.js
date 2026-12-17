import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularEncargos, lancamentoDeEncargos } from "../src/lib/encargos.js";

const d = (dia, mes1, ano = 2026) => ({ ano, mes: mes1 - 1, dia });
const calc = (venc, hoje, extra = {}) => calcularEncargos({ valor: 1000, venc, hoje, ...extra });

test("antes do vencimento e no próprio dia não há encargo", () => {
  assert.deepEqual(calc(d(10, 12), d(9, 12)), { dias: 0, multa: 0, juros: 0, total: 1000 });
  assert.deepEqual(calc(d(10, 12), d(10, 12)), { dias: 0, multa: 0, juros: 0, total: 1000 });
});

test("multa de 2% uma vez e juros de 1% ao mês por dia corrido", () => {
  // quinta 10/12 → quarta 16/12: 6 dias
  assert.deepEqual(calc(d(10, 12), d(16, 12)), { dias: 6, multa: 20, juros: 2, total: 1022 });
  // quinta 10/09 → 10/12: 91 dias
  assert.deepEqual(calc(d(10, 9), d(10, 12)), { dias: 91, multa: 20, juros: 30.33, total: 1050.33 });
});

test("vencimento no sábado ou no domingo passa para a segunda", () => {
  assert.equal(calc(d(12, 12), d(14, 12)).total, 1000); // sábado → paga na segunda
  assert.equal(calc(d(13, 12), d(14, 12)).total, 1000); // domingo → paga na segunda
  assert.equal(calc(d(12, 12), d(15, 12)).dias, 1);      // terça já conta
});

test("vira o mês e o ano sem perder dias", () => {
  assert.equal(calc(d(31, 12), d(2, 1, 2027)).dias, 2);
});

test("percentuais configuráveis, inclusive zero", () => {
  assert.equal(calc(d(10, 12), d(16, 12), { multaPct: 0, jurosMesPct: 0 }).total, 1000);
  assert.equal(calc(d(10, 12), d(16, 12), { multaPct: 10, jurosMesPct: 0 }).total, 1100);
});

test("valor inválido não gera encargo", () => {
  assert.equal(calcularEncargos({ valor: -5, venc: d(10, 12), hoje: d(16, 12) }).total, 0);
  assert.equal(calcularEncargos({ valor: 100, venc: null, hoje: d(16, 12) }).total, 100);
});

test("multa e juros viram uma receita separada, paga na data da baixa", () => {
  const titulo = { id: "a", tipo: "entrada", descricao: "Mensalidade", clienteId: "c1", clienteNome: "Farol", boletoId: "b1", valor: 1000 };
  const l = lancamentoDeEncargos(titulo, { multa: 20, juros: 2 }, { dataPagamento: "16/12/2026", contaId: "cb1" });
  assert.deepEqual(
    [l.tipo, l.status, l.valor, l.contaId, l.data, l.dataPagamento, l.clienteId, l.origem, l.boletoId],
    ["entrada", "pago", 22, "cb1", "16/12/2026", "16/12/2026", "c1", "encargos", undefined],
  );
  assert.equal(lancamentoDeEncargos(titulo, { multa: 0, juros: 0 }, { dataPagamento: "16/12/2026" }), null);
});
