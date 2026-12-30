import { test } from "node:test";
import assert from "node:assert/strict";
import { diasUteisDoMes, ocupacaoPorTipo, normalizarMeta, metasVsRealizado, distribuirAnual } from "../src/lib/ocupacaoMetas.js";

test("dias úteis: dezembro/2026 tem 23; fevereiro/2027 tem 20", () => {
  assert.equal(diasUteisDoMes(2026, 11), 23);
  assert.equal(diasUteisDoMes(2027, 1), 20);
});

const SALAS = [
  { id: "s1", tipo: "Reunião", contratada: false },
  { id: "s2", tipo: "Reunião", contratada: false },
  { id: "s3", tipo: "Privativa", contratada: true },
  { id: "s4", tipo: "Privativa", contratada: true },
  { id: "s5", tipo: "Privativa", contratada: false },
  { id: "s6", tipo: "Auditório", contratada: false, active: false },
];

test("ocupação por tipo separa locação (salas fixas) de uso por reserva (horas)", () => {
  const reservas = [{ sala: "s1", dur: 4 }, { sala: "s1", dur: 2 }, { sala: "s3", dur: 8 }, { sala: "xx", dur: 9 }];
  const r = ocupacaoPorTipo(SALAS, reservas, { ano: 2026, mes: 11 });
  const reuniao = r.find((x) => x.tipo === "Reunião");
  assert.equal(reuniao.espacos, 2);
  assert.equal(reuniao.reservaveis, 2);
  assert.equal(reuniao.horasReservadas, 6);
  assert.equal(reuniao.horasCapacidade, 2 * 23 * 10);
  assert.equal(reuniao.usoPct, Math.round((6 / 460) * 100));
  const priv = r.find((x) => x.tipo === "Privativa");
  assert.equal(priv.espacos, 3);
  assert.equal(priv.locados, 2);
  assert.equal(priv.locacaoPct, 67);
  assert.equal(priv.horasReservadas, 0, "hora reservada em sala locada não conta como uso reservável");
  assert.equal(r.some((x) => x.tipo === "Auditório"), false, "espaço inativo fora");
});

test("tipo só com salas locadas não tem uso por reserva (null, não 0%)", () => {
  const r = ocupacaoPorTipo([{ id: "a", tipo: "Fixa", contratada: true }], [], { ano: 2026, mes: 11 });
  assert.equal(r[0].usoPct, null);
  assert.equal(r[0].locacaoPct, 100);
});

test("uso nunca passa de 100%", () => {
  const r = ocupacaoPorTipo([{ id: "a", tipo: "X", contratada: false }], [{ sala: "a", dur: 9999 }], { ano: 2026, mes: 11 });
  assert.equal(r[0].usoPct, 100);
});

test("meta normalizada: 12 meses, inválidos viram 0", () => {
  const m = normalizarMeta({ receita: [100, "abc", -5, 50.5], clientesNovos: null }, 2027);
  assert.equal(m.receita.length, 12);
  assert.deepEqual(m.receita.slice(0, 4), [100, 0, 0, 50.5]);
  assert.deepEqual(m.clientesNovos, Array(12).fill(0));
});

test("metas × realizado: receita por competência e clientes novos pelo mês de entrada", () => {
  const meta = { ano: 2027, receita: [1000, 2000], clientesNovos: [2, 0] };
  const lancs = [
    { id: "1", tipo: "entrada", status: "pago", valor: 600, mes: 0, ano: 2027, categoria: "Receita Operacional Bruta" },
    { id: "2", tipo: "entrada", status: "previsto", valor: 400, mes: 0, ano: 2027, categoria: "Receita Operacional Bruta" },
    { id: "3", tipo: "entrada", status: "pago", valor: 500, mes: 0, ano: 2026, categoria: "Receita Operacional Bruta" },
  ];
  const clientes = [{ desde: "2027-01-10" }, { desde: "2027-01-31" }, { desde: "2026-01-10" }, { desde: "" }];
  const r = metasVsRealizado(meta, { lancamentos: lancs, clientes });
  assert.equal(r.linhas[0].receita, 600);
  assert.equal(r.linhas[0].receitaPct, 60);
  assert.equal(r.linhas[0].clientesNovos, 2);
  assert.equal(r.linhas[0].clientesPct, 100);
  assert.equal(r.linhas[1].receitaPct, 0);
  assert.equal(r.linhas[2].receitaPct, null, "sem meta não há percentual");
  assert.equal(r.total.metaReceita, 3000);
  assert.equal(r.total.receita, 600);
  assert.equal(r.total.receitaPct, 20);
});

test("distribuir o total anual fecha o valor exato", () => {
  const d = distribuirAnual(100000);
  assert.equal(d.length, 12);
  assert.equal(Math.round(d.reduce((s, x) => s + x, 0) * 100), 10000000);
  const e = distribuirAnual(100);
  assert.equal(Math.round(e.reduce((s, x) => s + x, 0) * 100), 10000);
  assert.deepEqual(distribuirAnual(0), Array(12).fill(0));
});
