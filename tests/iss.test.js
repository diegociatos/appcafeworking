import { test } from "node:test";
import assert from "node:assert/strict";
import { ehGuiaIss, issDestacado, issRecolhido, comparativoIss } from "../src/lib/iss.js";

const NOTAS = [
  { id: "n1", status: "autorizada", iss: 10, emitidaEm: "2026-12-05T10:00:00Z" },
  { id: "n2", status: "autorizada", iss: 5.5, emitidaEm: "2026-11-20T10:00:00Z" },
  { id: "n3", status: "cancelada", iss: 99, emitidaEm: "2026-12-06T10:00:00Z" },
  { id: "n4", status: "simulada", iss: 99, emitidaEm: "2026-12-06T10:00:00Z" },
  { id: "n5", status: "autorizada", iss: 7, emitidaEm: "2025-12-06T10:00:00Z" },
];
const guia = (id, extra) => ({ id, tipo: "saida", status: "pago", valor: 12, subcategoria: "ISS", categoria: "Tributos", mes: 11, ano: 2026, dataPagamento: "10/12/2026", data: "10/12/2026", ...extra });

test("destacado: só nota autorizada do período; cancelada e simulada ficam fora", () => {
  assert.equal(issDestacado(NOTAS, { ano: 2026 }).total, 15.5);
  assert.equal(issDestacado(NOTAS, { ano: 2026, mes: 11 }).total, 10);
  assert.equal(issDestacado(NOTAS, { ano: 2026, mes: 11 }).notas, 1);
  assert.equal(issDestacado([], { ano: 2026 }).total, 0);
});

test("guia de ISS: saída com subcategoria ISS; não confunde com outros tributos nem com entrada", () => {
  assert.equal(ehGuiaIss(guia("a")), true);
  assert.equal(ehGuiaIss(guia("a", { subcategoria: "iss retido" })), true);
  assert.equal(ehGuiaIss(guia("a", { subcategoria: "Simples Nacional" })), false);
  assert.equal(ehGuiaIss(guia("a", { subcategoria: "Taxas" })), false);
  assert.equal(ehGuiaIss(guia("a", { tipo: "entrada" })), false);
});

test("recolhido: guia paga no ano/mês pela data do pagamento; previsto, teste e transferência fora", () => {
  const ls = [
    guia("a"),
    guia("b", { dataPagamento: "05/01/2027", data: "05/01/2027", mes: 0, ano: 2027 }),
    guia("c", { status: "previsto", dataPagamento: "" }),
    guia("d", { teste: true }),
    guia("e", { transferenciaId: "t1" }),
  ];
  assert.equal(issRecolhido(ls, { ano: 2026 }).total, 12);
  assert.equal(issRecolhido(ls, { ano: 2026, mes: 11 }).guias, 1);
  assert.equal(issRecolhido(ls, { ano: 2027 }).total, 12);
  assert.equal(issRecolhido(ls, { ano: 2026, mes: 0 }).total, 0);
});

test("comparativo: Simples (sem guia de ISS) mostra recolhido zero e diferença = destacado", () => {
  const c = comparativoIss(NOTAS, [], { ano: 2026 });
  assert.deepEqual(c, { destacado: 15.5, recolhido: 0, diferenca: 15.5, notas: 2, guias: 0 });
  const d = comparativoIss(NOTAS, [guia("a")], { ano: 2026 });
  assert.equal(d.diferenca, 3.5);
});
