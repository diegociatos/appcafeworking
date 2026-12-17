import { test } from "node:test";
import assert from "node:assert/strict";
import { montarTransferencia, ehTransferencia, semTransferencias, idsDoPar, agruparTransferencias } from "../src/lib/transferencias.js";

const base = { id: "TRF-1", origemId: "inter", destinoId: "caixa", valor: 500, dataISO: "2026-12-17", descricao: "" };

test("gera saída na origem e entrada no destino, pagas e com o mesmo vínculo", () => {
  const r = montarTransferencia(base);
  assert.equal(r.ok, true);
  const [s, e] = r.pernas;
  assert.deepEqual([s.tipo, s.contaId, e.tipo, e.contaId], ["saida", "inter", "entrada", "caixa"]);
  for (const p of r.pernas) {
    assert.equal(p.transferenciaId, "TRF-1");
    assert.equal(p.status, "pago");
    assert.equal(p.valor, 500);
    assert.equal(p.categoria, "Conta Movimentação");
    assert.equal(p.subcategoria, "Transferência entre contas");
    assert.equal(p.dataPagamento, "17/12/2026");
    assert.equal(p.data, "17/12/2026");
    assert.equal(p.mes, 11);
    assert.equal(p.ano, 2026);
  }
  assert.notEqual(s.id, e.id);
});

test("recusa mesma conta, valor zero ou negativo, conta faltando e data inválida", () => {
  assert.equal(montarTransferencia({ ...base, destinoId: "inter" }).ok, false);
  assert.equal(montarTransferencia({ ...base, valor: 0 }).ok, false);
  assert.equal(montarTransferencia({ ...base, valor: -10 }).ok, false);
  assert.equal(montarTransferencia({ ...base, origemId: "" }).ok, false);
  assert.equal(montarTransferencia({ ...base, dataISO: "" }).ok, false);
  assert.equal(montarTransferencia({ ...base, dataISO: "2026-02-31" }).ok, false);
});

test("valor é arredondado em centavos", () => {
  assert.equal(montarTransferencia({ ...base, valor: 10.005 }).pernas[0].valor, 10.01);
});

test("semTransferencias tira só as pernas de transferência", () => {
  const lista = [{ id: "a" }, { id: "b", transferenciaId: "TRF-1" }, { id: "c", categoria: "Conta Movimentação" }];
  assert.deepEqual(semTransferencias(lista).map((l) => l.id), ["a", "c"]);
  assert.equal(ehTransferencia(lista[1]), true);
  assert.equal(ehTransferencia(null), false);
});

test("idsDoPar devolve as duas pontas a partir de qualquer uma", () => {
  const lista = [{ id: "s", transferenciaId: "T" }, { id: "e", transferenciaId: "T" }, { id: "x", transferenciaId: "U" }, { id: "y" }];
  assert.deepEqual([...idsDoPar(lista, "e")].sort(), ["e", "s"]);
  assert.deepEqual([...idsDoPar(lista, "y")], ["y"]);
  assert.deepEqual([...idsDoPar(lista, "nao-existe")], ["nao-existe"]);
});

test("agrupa as pernas numa linha por transferência, mais recente primeiro, e marca a incompleta", () => {
  const a = montarTransferencia(base).pernas;
  const b = montarTransferencia({ ...base, id: "TRF-2", dataISO: "2026-12-18", valor: 80 }).pernas;
  const g = agruparTransferencias([...a, b[0], { id: "solto" }]);
  assert.deepEqual(g.map((t) => [t.id, t.valor, t.completa]), [["TRF-2", 80, false], ["TRF-1", 500, true]]);
  assert.equal(g[1].origemId, "inter");
  assert.equal(g[1].destinoId, "caixa");
  assert.equal(g[1].data, "17/12/2026");
});
