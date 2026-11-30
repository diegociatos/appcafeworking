import { test } from "node:test";
import assert from "node:assert/strict";
import { taxaParceria, acertoParceria, FAIXAS_TAXA_PARCERIA } from "../src/lib/taxaParceria.js";

test("faixas progressivas 20/15/13", () => {
  assert.deepEqual(FAIXAS_TAXA_PARCERIA.map((f) => f.aliquota), [0.20, 0.15, 0.13]);
});

test("dentro da 1a faixa: 20% sobre o total", () => {
  const r = taxaParceria(5000);
  assert.equal(r.taxa, 1000);        // 20% de 5.000
  assert.equal(r.efetiva, 0.20);
});

test("exatamente R$ 6.000 → só a 1a faixa", () => {
  assert.equal(taxaParceria(6000).taxa, 1200);
});

test("R$ 10.000 → 20%×6k + 15%×4k", () => {
  const r = taxaParceria(10000);
  assert.equal(r.taxa, 1800);        // 1200 + 600
  assert.equal(round4(r.efetiva), 0.18);
});

test("R$ 20.000 → 20%×6k + 15%×14k", () => {
  assert.equal(taxaParceria(20000).taxa, 3300); // 1200 + 2100
});

test("R$ 25.000 → progressiva nas 3 faixas", () => {
  const r = taxaParceria(25000);
  assert.equal(r.taxa, 3950);        // 1200 + 2100 + 650
  assert.equal(round4(r.efetiva), 0.158);
  assert.equal(r.faixas.length, 3);
});

test("receita zero/inválida → taxa zero", () => {
  assert.equal(taxaParceria(0).taxa, 0);
  assert.equal(taxaParceria(-10).taxa, 0);
  assert.equal(taxaParceria(undefined).taxa, 0);
});

test("acerto: split reteve 25% e a progressiva é menor → crédito ao parceiro", () => {
  // Receita 10.000, split reteve 25% = 2.500; devido progressivo = 1.800
  const a = acertoParceria(10000, 2500);
  assert.equal(a.devido, 1800);
  assert.equal(a.retido, 2500);
  assert.equal(a.acerto, 700);       // Café reteve a mais → devolve ao parceiro
  assert.equal(a.aCreditoDoParceiro, true);
});

test("acerto: split reteve de menos → débito do parceiro", () => {
  const a = acertoParceria(10000, 1500); // devido 1.800, reteve 1.500
  assert.equal(a.acerto, -300);
  assert.equal(a.aCreditoDoParceiro, false);
});

test("acerto: split alinhado à faixa cheia (20%) ainda credita o excedente", () => {
  const a = acertoParceria(10000, 2000); // reteve 20% = 2.000; devido 1.800
  assert.equal(a.acerto, 200);
});

function round4(n) { return Math.round(n * 10000) / 10000; }
