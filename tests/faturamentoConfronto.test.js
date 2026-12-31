import { test } from "node:test";
import assert from "node:assert/strict";
import { montarFaturamento, filtrar, resumirNotas, vigenteNoMes } from "../src/lib/faturamento.js";
import { confrontoDoMes, chaveDoCliente } from "../src/lib/faturamentoConfronto.js";

const HOJE = "2026-12-17";
const dez = { ano: 2026, mes: 11 };
const contrato = (p = {}) => ({
  id: "ct1", cliente: "Empresa A", documento: "11.222.333/0001-44", plano: "Sala Privativa", valorMensal: 1000,
  status: "ativo", mesInicial: 0, anoInicial: 2026, meses: 12, periodicidade: "mensal", ...p,
});
const boleto = (p = {}) => ({
  id: "b1", sacado: "Empresa A", sacadoDocumento: "11222333000144", sacadoEmail: "a@x.com", valor: 1000,
  vencimento: "2026-12-10", linhaDigitavel: "00190.1", status: "registrado", criadoEm: "2026-12-01T13:00:00Z", ...p,
});
const cobranca = (p = {}) => ({
  id: "c1", cliente: "Avulso Ltda", documento: "55666777000188", email: "d@x.com", valor: 90, valorPago: null,
  vencimento: "2026-12-12", pagoEm: null, criadaEm: "2026-12-07T13:00:00Z", status: "pendente", tipo: "pix",
  invoiceUrl: "https://asaas/i/1", boletoUrl: "", notaId: null, teste: false, ...p,
});
const montar = (p = {}) => montarFaturamento({ boletos: [], cobrancas: [], lancamentos: [], notas: [], envios: [], hoje: HOJE, ...p });
const confronto = (p = {}) => confrontoDoMes({ contratos: [], titulos: [], ...dez, ...p });

test("contrato sem nenhum título no mês = ainda não faturado, com o valor a faturar", () => {
  const r = confronto({ contratos: [contrato()] });
  assert.equal(r.linhas[0].situacao, "nao_faturado");
  assert.equal(r.linhas[0].aFaturar, 1000);
  assert.equal(r.totais.contratos.contratado, 1000);
  assert.equal(r.totais.contratos.naoFaturados, 1);
});

test("faturado igual ao contratado: em aberto, e recebido quando pago", () => {
  const aberto = confronto({ contratos: [contrato()], titulos: montar({ boletos: [boleto()] }) });
  assert.equal(aberto.linhas[0].situacao, "em_aberto");
  assert.equal(aberto.totais.contratos.aReceber, 1000);
  const pago = confronto({ contratos: [contrato()], titulos: montar({ boletos: [boleto({ status: "pago", pagoEm: "2026-12-11" })] }) });
  assert.equal(pago.linhas[0].situacao, "recebido");
  assert.equal(pago.totais.contratos.recebido, 1000);
  assert.equal(pago.totais.contratos.aReceber, 0);
});

test("faturado a menos e acima do contrato", () => {
  assert.equal(confronto({ contratos: [contrato()], titulos: montar({ boletos: [boleto({ valor: 600 })] }) }).linhas[0].situacao, "faturado_a_menos");
  const menos = confronto({ contratos: [contrato()], titulos: montar({ boletos: [boleto({ valor: 600 })] }) });
  assert.equal(menos.linhas[0].aFaturar, 400);
  assert.equal(confronto({ contratos: [contrato()], titulos: montar({ boletos: [boleto({ valor: 1200 })] }) }).linhas[0].situacao, "faturado_acima");
});

test("título sem contrato é avulso e não entra nos totais dos contratos", () => {
  const r = confronto({ contratos: [contrato()], titulos: montar({ cobrancas: [cobranca({ status: "pago", pagoEm: "2026-12-12T15:00:00Z" })] }) });
  assert.equal(r.totais.avulsos.faturado, 90);
  assert.equal(r.totais.avulsos.recebido, 90);
  assert.equal(r.totais.contratos.faturado, 0);
  assert.equal(r.linhas.find((l) => l.cliente === "Avulso Ltda").situacao, "avulso");
});

test("liga o título ao contrato por contratoId, documento ou nome; não soma duas vezes", () => {
  const porLanc = montar({ boletos: [boleto({ sacado: "Nome Diferente", sacadoDocumento: "" })], lancamentos: [{ tipo: "entrada", boletoId: "b1", contratoId: "ct1", status: "previsto" }] });
  assert.equal(confronto({ contratos: [contrato()], titulos: porLanc }).totais.contratos.faturado, 1000);
  const porNome = montar({ boletos: [boleto({ sacadoDocumento: "", sacado: "EMPRESA á" })] });
  assert.equal(confronto({ contratos: [contrato({ cliente: "Empresa A" })], titulos: porNome }).totais.contratos.faturado, 1000);
});

test("contrato encerrado, fora do prazo ou anual fora do mês de início não é contratado", () => {
  assert.equal(confronto({ contratos: [contrato({ status: "encerrado" })] }).totais.contratos.contratado, 0);
  assert.equal(confronto({ contratos: [contrato({ meses: 6 })] }).totais.contratos.contratado, 0, "jan a jun: dezembro está fora");
  assert.equal(confronto({ contratos: [contrato({ periodicidade: "anual" })] }).totais.contratos.contratado, 0, "anual cobra só em janeiro");
  assert.equal(vigenteNoMes(contrato({ periodicidade: "anual" }), { ano: 2026, mes: 0 }), true);
});

test("contrato sem ano de início vale como do ano atual (mesma regra do store)", () => {
  const anoAtual = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 4));
  const legado = contrato({ anoInicial: undefined, mesInicial: 0, meses: 12 });
  assert.equal(vigenteNoMes(legado, { ano: anoAtual, mes: 5 }), true);
  assert.equal(vigenteNoMes(legado, { ano: anoAtual + 1, mes: 5 }), false);
});

test("dois contratos do mesmo cliente somam; cobrança de teste não é faturado", () => {
  const r = confronto({
    contratos: [contrato(), contrato({ id: "ct2", plano: "Endereço Fiscal", valorMensal: 119 })],
    titulos: montar({ cobrancas: [cobranca({ teste: true, cliente: "Empresa A", documento: "11222333000144", valor: 119 })] }),
  });
  assert.equal(r.totais.contratos.contratado, 1119);
  assert.equal(r.totais.contratos.faturado, 0);
  assert.equal(r.linhas.length, 1);
});

test("mês de outra base: pagamento conta pelo dia do pagamento", () => {
  const titulos = montar({ boletos: [boleto({ vencimento: "2026-11-28", status: "pago", pagoEm: "2026-12-02" })] });
  assert.equal(confronto({ contratos: [contrato()], titulos, base: "vencimento" }).totais.contratos.faturado, 0);
  assert.equal(confronto({ contratos: [contrato()], titulos, base: "pagamento" }).totais.contratos.recebido, 1000);
  assert.equal(filtrar(titulos, { ...dez, base: "pagamento" }).length, 1);
  assert.equal(filtrar(titulos, { ...dez, base: "vencimento" }).length, 0);
});

test("competência vem da parcela do contrato; sem parcela, do vencimento", () => {
  const t = montar({
    boletos: [boleto({ vencimento: "2027-01-05" }), boleto({ id: "b2", vencimento: "2027-01-05", linhaDigitavel: "x" })],
    lancamentos: [{ tipo: "entrada", boletoId: "b1", contratoId: "ct1", status: "previsto", ano: 2026, mes: 11 }],
  });
  assert.equal(t.find((x) => x.id === "b1").competencia, "2026-12-01");
  assert.equal(t.find((x) => x.id === "b2").competencia, "2027-01-01");
  assert.equal(filtrar(t, { ...dez, base: "competencia" }).length, 1);
});

test("situação da nota: emitida, processando, falha ou sem nota; cancelada e simulada não valem", () => {
  const nota = (p) => ({ id: "n1", numero: "77", status: "autorizada", pdfUrl: "", boletoId: "b1", cobrancaId: null, ...p });
  const estado = (notas) => montar({ boletos: [boleto()], notas })[0].notaEstado;
  assert.equal(estado([nota()]), "emitida");
  assert.equal(estado([nota({ status: "processando" })]), "processando");
  assert.equal(estado([nota({ status: "erro" })]), "falha");
  assert.equal(estado([nota({ status: "erro" }), nota({ id: "n2", status: "autorizada" })]), "emitida", "reemitida depois do erro");
  assert.equal(estado([nota({ status: "cancelada" })]), "sem_nota");
  assert.equal(estado([nota({ status: "simulada" })]), "sem_nota");
  assert.equal(estado([]), "sem_nota");
});

test("resumo de notas conta cada estado e as sem nota já pagas", () => {
  const nota = (id, boletoId, status) => ({ id, numero: id, status, boletoId, cobrancaId: null });
  const titulos = montar({
    boletos: [boleto({ id: "b1" }), boleto({ id: "b2", linhaDigitavel: "2" }), boleto({ id: "b3", linhaDigitavel: "3", status: "pago", pagoEm: "2026-12-11" }), boleto({ id: "b4", linhaDigitavel: "4" })],
    notas: [nota("n1", "b1", "autorizada"), nota("n2", "b2", "erro")],
  });
  const r = resumirNotas(titulos);
  assert.deepEqual([r.emitida, r.falha, r.sem_nota, r.semNotaPagas, r.valorSemNota], [1, 1, 2, 1, 2000]);
});

test("chave do cliente: documento completo ou nome sem acento", () => {
  assert.equal(chaveDoCliente("11.222.333/0001-44", "X"), "d:11222333000144");
  assert.equal(chaveDoCliente("", "João Ávila"), "n:joao avila");
  assert.equal(chaveDoCliente("123", "João Ávila"), "n:joao avila", "documento curto demais não identifica");
});
