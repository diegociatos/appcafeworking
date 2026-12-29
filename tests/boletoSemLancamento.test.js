import { test } from "node:test";
import assert from "node:assert/strict";
import { montarFaturamento, lancamentoDoBoleto, contratosPrazoEncerrado } from "../src/lib/faturamento.js";

const HOJE = "2026-12-29";
const boleto = (p = {}) => ({
  id: "7cd1bc14-530c-431b-9033-55a589bab6cd", sacado: "ROYAL SERVICOS LTDA", sacadoDocumento: "11222333000144",
  valor: 119.65, vencimento: "2026-12-24", status: "pago", linhaDigitavel: "00190.1", ...p,
});

// --- 1. Boleto emitido sem parcela de contrato gera o lançamento previsto -----------------------

test("lancamentoDoBoleto: entrada prevista, ligada ao boleto, com data BR e competência do vencimento", () => {
  const l = lancamentoDoBoleto(boleto());
  assert.equal(l.tipo, "entrada");
  assert.equal(l.status, "previsto");
  assert.equal(l.boletoId, "7cd1bc14-530c-431b-9033-55a589bab6cd");
  assert.equal(l.valor, 119.65);
  assert.equal(l.data, "24/12/2026");
  assert.equal(l.dataVencimento, "24/12/2026");
  assert.equal(l.mes, 11);
  assert.equal(l.ano, 2026);
  assert.equal(l.categoria, "Receita Operacional Bruta");
  assert.match(l.descricao, /ROYAL SERVICOS LTDA/);
  assert.equal(l.contaId, undefined, "a conta é escolhida por quem dá a baixa");
});

test("lancamentoDoBoleto: leva cliente e contrato quando o boleto nasce de um contrato", () => {
  const l = lancamentoDoBoleto(boleto(), { clienteId: "c1", contratoId: "ct1", descricao: "Endereço Fiscal · ROYAL", subcategoria: "Endereço Fiscal" });
  assert.equal(l.clienteId, "c1");
  assert.equal(l.contratoId, "ct1");
  assert.equal(l.descricao, "Endereço Fiscal · ROYAL");
  assert.equal(l.subcategoria, "Endereço Fiscal");
  assert.equal(l.recorrente, true);
});

test("lancamentoDoBoleto: vencimento em outro mês/ano dá a competência certa", () => {
  const l = lancamentoDoBoleto(boleto({ vencimento: "2027-01-05" }));
  assert.deepEqual([l.mes, l.ano, l.data], [0, 2027, "05/01/2027"]);
});

test("lancamentoDoBoleto: sem boleto ou sem vencimento válido não monta nada", () => {
  assert.equal(lancamentoDoBoleto(null), null);
  assert.equal(lancamentoDoBoleto(boleto({ id: "" })), null);
  assert.equal(lancamentoDoBoleto(boleto({ vencimento: "" })), null);
});

// --- 2. Data do pagamento: o banco grava a data à meia-noite UTC, não um instante ----------------

const pagoEm = (pagoEm) => montarFaturamento({ boletos: [boleto({ pagoEm })], hoje: HOJE })[0].pagamento.em;

test("pagamento gravado como meia-noite UTC continua sendo o mesmo dia (não volta para 23/12)", () => {
  assert.equal(pagoEm("2026-12-24T00:00:00+00:00"), "2026-12-24");
  assert.equal(pagoEm("2026-12-24 00:00:00+00"), "2026-12-24");
  assert.equal(pagoEm("2026-12-24T00:00:00Z"), "2026-12-24");
  assert.equal(pagoEm("2026-12-24T00:00:00.000Z"), "2026-12-24");
});

test("pagamento só com a data, ou com instante real, não é alterado", () => {
  assert.equal(pagoEm("2026-12-24"), "2026-12-24");
  assert.equal(pagoEm("2026-12-24T15:30:00Z"), "2026-12-24T15:30:00Z");
  assert.equal(pagoEm(null), null);
});

// --- 3. Contrato ativo que passou do prazo ------------------------------------------------------

const contrato = (p = {}) => ({ id: "ct1", cliente: "ROYAL", status: "ativo", periodicidade: "mensal", mesInicial: 9, anoInicial: 2024, meses: 26, ...p });
const dez26 = { ano: 2026, mes: 11 };

test("contrato mensal ativo cujo prazo acabou antes do mês aparece como prazo encerrado", () => {
  // out/2024 + 26 meses = última parcela em nov/2026
  assert.deepEqual(contratosPrazoEncerrado([contrato()], dez26).map((c) => c.id), ["ct1"]);
});

test("dentro do prazo, encerrado, cancelado ou anual não aparecem", () => {
  const lista = [
    contrato({ id: "dentro", meses: 27 }),                 // última parcela em dez/2026
    contrato({ id: "enc", status: "encerrado" }),
    contrato({ id: "canc", status: "cancelado" }),
    contrato({ id: "anual", periodicidade: "anual", meses: 12, mesInicial: 0, anoInicial: 2024 }),
    contrato({ id: "semdata", anoInicial: undefined, mesInicial: undefined }),
  ];
  assert.deepEqual(contratosPrazoEncerrado(lista, dez26).map((c) => c.id), []);
});

test("prazo ausente vale 1 mês (mesma regra de contratosSemFaturamento)", () => {
  assert.deepEqual(contratosPrazoEncerrado([contrato({ meses: undefined, mesInicial: 0, anoInicial: 2026 })], dez26).map((c) => c.id), ["ct1"]);
});
