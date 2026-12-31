import test from "node:test";
import assert from "node:assert/strict";
import { dadosDeRecebimento, dadosDeRetirada, historicoDaCorrespondencia } from "../src/lib/correspondenciaRegistro.js";

test("recebimento guarda o colaborador, sem espaço sobrando", () => {
  assert.deepEqual(dadosDeRecebimento("  Gabriela   Microni "), { recebidoPor: "Gabriela Microni" });
  assert.deepEqual(dadosDeRecebimento(undefined), { recebidoPor: "" });
});

test("retirada exige quem retirou e guarda quem entregou e quando", () => {
  const d = dadosDeRetirada({ retiradoPor: " João da Silva ", colaborador: "Gabriela", agora: "2026-12-31T14:00:00.000Z" });
  assert.deepEqual(d, { status: "retirada", retiradaEm: "2026-12-31T14:00:00.000Z", retiradoPor: "João da Silva", retiradaRegistradaPor: "Gabriela" });
  assert.throws(() => dadosDeRetirada({ retiradoPor: "   ", colaborador: "G", agora: "x" }), /quem retirou/);
});

test("histórico em ordem, só com o que existe (registro antigo continua legível)", () => {
  const fmt = (v) => `<${v}>`;
  assert.deepEqual(historicoDaCorrespondencia({}, fmt), []);
  assert.deepEqual(historicoDaCorrespondencia({ recebidoEm: "a" }, fmt), ["Recebida em <a>"]);
  const c = { recebidoEm: "a", recebidoPor: "Ana", notificadoEm: "b", retiradaEm: "c", retiradoPor: "João", retiradaRegistradaPor: "Ana" };
  assert.deepEqual(historicoDaCorrespondencia(c, fmt), ["Recebida em <a> · registrada por Ana", "Cliente notificado em <b>", "Retirada em <c> por João · entregue por Ana"]);
  assert.deepEqual(historicoDaCorrespondencia({ retiradaEm: "c" }, fmt), ["Retirada em <c>"]);
});
