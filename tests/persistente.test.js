import { test } from "node:test";
import assert from "node:assert/strict";
import { lerPersistido, gravarPersistido, limparPersistidos } from "../src/lib/persistente.js";

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } };
};

test("grava e lê de volta; sem nada salvo, devolve o padrão", () => {
  const s = memoria();
  assert.equal(lerPersistido(s, "tela:filtro", "todas"), "todas");
  gravarPersistido(s, "tela:filtro", "vencido");
  assert.equal(lerPersistido(s, "tela:filtro", "todas"), "vencido");
});

test("objeto salvo por versão antiga é completado com o padrão", () => {
  const s = memoria();
  gravarPersistido(s, "t", { mes: 3 });
  assert.deepEqual(lerPersistido(s, "t", { mes: 0, ano: 2026, busca: "" }), { mes: 3, ano: 2026, busca: "" });
});

test("valor corrompido ou de outro tipo volta ao padrão", () => {
  const s = memoria();
  s.setItem("cw:ux:a", "{quebrado");
  assert.equal(lerPersistido(s, "a", 5), 5);
  gravarPersistido(s, "b", "texto");
  assert.equal(lerPersistido(s, "b", 5), 5);
});

test("sem storage ou storage que falha não quebra", () => {
  assert.equal(lerPersistido(null, "x", 1), 1);
  assert.equal(gravarPersistido(null, "x", 1), false);
  const cheio = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
  assert.equal(gravarPersistido(cheio, "x", 1), false);
});

test("limpar remove só as chaves da tela", () => {
  const s = memoria();
  gravarPersistido(s, "fat:a", 1); gravarPersistido(s, "fat:b", 2); gravarPersistido(s, "cli:a", 3);
  s.setItem("outra-coisa", "x");
  assert.equal(limparPersistidos(s, "fat:"), 2);
  assert.equal(lerPersistido(s, "cli:a", 0), 3);
  assert.equal(s.getItem("outra-coisa"), "x");
});
