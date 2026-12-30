import { test } from "node:test";
import assert from "node:assert/strict";
import { resumoDaUnidade } from "../src/lib/indicadores.js";

const cli = (id, unidadeId, status = "ativo") => ({ id, unidadeId, status });
const ent = (id, unidadeId, valor, extra = {}) => ({ id, unidadeId, tipo: "entrada", status: "pago", valor, mes: 11, ano: 2026, categoria: "Receita Operacional Bruta", ...extra });

test("clientes ativos e receita do mês são calculados dos dados, por unidade", () => {
  const clientes = [cli("a", "lux"), cli("b", "lux"), cli("c", "lux", "inativo"), cli("d", "est")];
  const lancamentos = [ent("1", "lux", 1000), ent("2", "lux", 500, { mes: 10 }), ent("3", "est", 300)];
  assert.deepEqual(resumoDaUnidade("lux", { clientes, lancamentos, ano: 2026, mes: 11 }), { membros: 2, receitaMes: 1000 });
  assert.deepEqual(resumoDaUnidade("est", { clientes, lancamentos, ano: 2026, mes: 11 }), { membros: 1, receitaMes: 300 });
});

test("unidade sem dados fica em zero; não usa campo gravado no cadastro", () => {
  assert.deepEqual(resumoDaUnidade("nova", { clientes: [], lancamentos: [], ano: 2026, mes: 11 }), { membros: 0, receitaMes: 0 });
  assert.deepEqual(resumoDaUnidade("lux", { ano: 2026, mes: 11 }), { membros: 0, receitaMes: 0 });
});

test("transferência e aporte não viram receita da unidade", () => {
  const lancamentos = [ent("1", "lux", 800), ent("2", "lux", 5000, { transferenciaId: "t1" })];
  assert.equal(resumoDaUnidade("lux", { clientes: [], lancamentos, ano: 2026, mes: 11 }).receitaMes, 800);
});
