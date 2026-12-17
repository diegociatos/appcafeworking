import { test } from "node:test";
import assert from "node:assert/strict";
import { montarFaturamento, filtrar, resumir, contratosSemFaturamento } from "../src/lib/faturamento.js";

const HOJE = "2026-12-17";
const boleto = (p = {}) => ({
  id: "b1", sacado: "Empresa A", sacadoDocumento: "11.222.333/0001-44", sacadoEmail: "a@exemplo.com", valor: 450,
  vencimento: "2026-12-20", linhaDigitavel: "00190.1", status: "registrado", pdfUrl: "https://x/b1.pdf",
  criadoEm: "2026-12-05T13:00:00Z", ...p,
});
const cobranca = (p = {}) => ({
  id: "c1", cliente: "Empresa D", documento: "55666777000188", email: "d@exemplo.com", valor: 600, valorPago: null,
  vencimento: "2026-12-12", pagoEm: null, criadaEm: "2026-12-07T13:00:00Z", status: "pendente", tipo: "pix",
  invoiceUrl: "https://asaas/i/1", boletoUrl: "", notaId: null, ...p,
});
const envio = (p = {}) => ({ status: "enviado", sent_at: "2026-12-05T13:05:00Z", opened_at: null, confirmed_at: null, linha: "00190.1", fatura: null, ...p });
const montar = (p = {}) => montarFaturamento({ boletos: [], cobrancas: [], lancamentos: [], notas: [], envios: [], hoje: HOJE, ...p });
const dez = { ano: 2026, mes: 11, base: "vencimento", situacao: "todas", busca: "" };

test("boleto cancelado ou com erro e cobrança cancelada ou estornada não são faturamento", () => {
  const t = montar({
    boletos: [boleto({ id: "a", status: "cancelado" }), boleto({ id: "b", status: "erro" }), boleto({ id: "ok" })],
    cobrancas: [cobranca({ id: "d", status: "cancelado" }), cobranca({ id: "e", status: "estornado" })],
  });
  assert.deepEqual(t.map((x) => x.id), ["ok"]);
});

test("boleto registrado com o lançamento pago aparece Pago (o banco não avisa)", () => {
  const [t] = montar({ boletos: [boleto()], lancamentos: [{ id: "l1", tipo: "entrada", status: "pago", boletoId: "b1", contratoId: "ct1" }] });
  assert.equal(t.pagamento.estado, "pago");
  assert.equal(t.lancamentoId, "l1");
  assert.equal(t.contratoId, "ct1");
});

test("boleto pago no banco aparece Pago mesmo sem lançamento", () => {
  assert.equal(montar({ boletos: [boleto({ status: "pago" })] })[0].pagamento.estado, "pago");
});

test("não pago: vencido com os dias de atraso, ou em aberto (vence hoje não é atraso)", () => {
  const de = (vencimento) => montar({ boletos: [boleto({ vencimento })] })[0].pagamento;
  assert.deepEqual([de("2026-12-15").estado, de("2026-12-15").dias], ["vencido", 2]);
  assert.equal(de("2026-12-17").estado, "aberto");
  assert.equal(de("2026-12-20").estado, "aberto");
});

test("falhou e depois foi reenviado com sucesso = enviado", () => {
  const [t] = montar({ boletos: [boleto()], envios: [envio({ status: "erro", sent_at: null }), envio()] });
  assert.equal(t.email.estado, "enviado");
  assert.equal(t.email.em, "2026-12-05T13:05:00Z");
});

test("só tentativas com erro = falhou", () => {
  const [t] = montar({ boletos: [boleto()], envios: [envio({ status: "erro", sent_at: null })] });
  assert.equal(t.email.estado, "falhou");
});

test("abertura e confirmação valem mais que envio", () => {
  const com = (p) => montar({ boletos: [boleto()], envios: [envio(), envio(p)] })[0].email.estado;
  assert.equal(com({ opened_at: "2026-12-06T10:00:00Z" }), "abriu");
  assert.equal(com({ opened_at: "2026-12-06T10:00:00Z", confirmed_at: "2026-12-06T10:01:00Z" }), "confirmou");
});

test("lembrete ainda na fila não conta como envio", () => {
  const [t] = montar({ boletos: [boleto()], envios: [envio({ status: "pendente", sent_at: null })] });
  assert.equal(t.email.estado, "sem_registro");
});

test("boleto sem linha digitável não casa com envio sem linha digitável", () => {
  const [t] = montar({ boletos: [boleto({ linhaDigitavel: null })], envios: [envio({ linha: null })] });
  assert.equal(t.email.estado, "sem_registro");
});

test("cobrança do Asaas casa com o envio pelo link da fatura", () => {
  const [t] = montar({ cobrancas: [cobranca()], envios: [envio({ linha: null, fatura: "https://asaas/i/1" })] });
  assert.equal(t.email.estado, "enviado");
  assert.equal(t.origem, "asaas");
  assert.equal(t.forma, "PIX");
});

test("consulta de envios falhou: indisponível, e ninguém entra em Não receberam", () => {
  const t = montar({ boletos: [boleto()], envios: null });
  assert.equal(t[0].email.estado, "indisponivel");
  assert.equal(resumir(t).naoReceberam.qtd, 0);
});

test("Não receberam conta falha e sem registro, só de título não pago", () => {
  const t = montar({
    boletos: [
      boleto({ id: "a", linhaDigitavel: "1" }),
      boleto({ id: "b", linhaDigitavel: "2", sacado: "Empresa B", sacadoDocumento: "99888777000166" }),
      boleto({ id: "c", linhaDigitavel: "3", status: "pago" }),
      boleto({ id: "d", linhaDigitavel: "4" }),
    ],
    envios: [envio({ linha: "2", status: "erro", sent_at: null }), envio({ linha: "4" })],
  });
  const r = resumir(t);
  assert.equal(r.naoReceberam.qtd, 2);
  assert.equal(r.naoReceberam.clientes, 2);
});

test("resumo soma faturado, recebido, em aberto e vencido", () => {
  const t = montar({
    boletos: [boleto({ id: "a", valor: 100.1, status: "pago" }), boleto({ id: "b", valor: 200.2 }), boleto({ id: "c", valor: 50, vencimento: "2026-12-10" })],
  });
  const r = resumir(t);
  assert.deepEqual([r.faturado, r.recebido, r.aberto, r.vencido], [350.3, 100.1, 200.2, 50]);
});

test("recebido usa o valor efetivamente pago da cobrança quando existe", () => {
  const t = montar({ cobrancas: [cobranca({ status: "pago", valorPago: 612.5, pagoEm: "2026-12-11T15:00:00Z" })] });
  assert.equal(resumir(t).recebido, 612.5);
});

test("nota casa pelo boleto, pela cobrança e pelo notaId; nota cancelada não casa", () => {
  const nota = (p) => ({ id: "n1", numero: "77", status: "autorizada", pdfUrl: "https://x/n.pdf", boletoId: null, cobrancaId: null, ...p });
  assert.equal(montar({ boletos: [boleto()], notas: [nota({ boletoId: "b1" })] })[0].nota.numero, "77");
  assert.equal(montar({ cobrancas: [cobranca()], notas: [nota({ cobrancaId: "c1" })] })[0].nota.numero, "77");
  assert.equal(montar({ cobrancas: [cobranca({ notaId: "n1" })], notas: [nota()] })[0].nota.numero, "77");
  assert.equal(montar({ boletos: [boleto()], notas: [nota({ boletoId: "b1", status: "cancelada" })] })[0].nota, null);
});

test("filtro por mês de vencimento e por mês de emissão", () => {
  const t = montar({ boletos: [boleto({ vencimento: "2027-01-05", criadoEm: "2026-12-20T13:00:00Z" })] });
  assert.equal(filtrar(t, dez).length, 0);
  assert.equal(filtrar(t, { ...dez, base: "emissao" }).length, 1);
  assert.equal(filtrar(t, { ...dez, ano: 2027, mes: 0 }).length, 1);
});

test("emissão às 23h de Brasília do dia 30 conta no mês do dia 30", () => {
  const t = montar({ boletos: [boleto({ criadoEm: "2026-12-01T02:00:00Z" })] });
  assert.equal(filtrar(t, { ...dez, mes: 10, base: "emissao" }).length, 1);
  assert.equal(filtrar(t, { ...dez, base: "emissao" }).length, 0);
});

test("filtros de situação e de busca (sem acento, por nome ou documento)", () => {
  const t = montar({
    boletos: [boleto({ id: "a", sacado: "Padaria São João", status: "pago" }), boleto({ id: "b", sacado: "Empresa B", vencimento: "2026-12-10", sacadoDocumento: "99.888.777/0001-66" })],
  });
  assert.deepEqual(filtrar(t, { ...dez, situacao: "recebido" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filtrar(t, { ...dez, situacao: "vencido" }).map((x) => x.id), ["b"]);
  assert.deepEqual(filtrar(t, { ...dez, situacao: "nao_receberam" }).map((x) => x.id), ["b"]);
  assert.deepEqual(filtrar(t, { ...dez, busca: "sao joao" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filtrar(t, { ...dez, busca: "99888777" }).map((x) => x.id), ["b"]);
});

const contrato = (p = {}) => ({
  id: "ct1", cliente: "Empresa Z", documento: "12.345.678/0001-90", status: "ativo", periodicidade: "mensal",
  mesInicial: 8, anoInicial: 2026, meses: 6, valorMensal: 300, ...p,
});
const mes = { ano: 2026, mes: 11 };

test("contrato vigente sem nenhum título no mês entra no aviso", () => {
  assert.deepEqual(contratosSemFaturamento([contrato()], [], mes).map((c) => c.id), ["ct1"]);
});

test("contrato com título no mês (por contrato, documento ou nome) não entra", () => {
  const porContrato = montar({ boletos: [boleto()], lancamentos: [{ id: "l1", tipo: "entrada", status: "previsto", boletoId: "b1", contratoId: "ct1" }] });
  const porDoc = montar({ boletos: [boleto({ sacadoDocumento: "12345678000190" })] });
  const porNome = montar({ boletos: [boleto({ sacado: "  empresa z ", sacadoDocumento: "" })] });
  for (const t of [porContrato, porDoc, porNome]) assert.equal(contratosSemFaturamento([contrato()], t, mes).length, 0);
  const outroMes = montar({ boletos: [boleto({ sacadoDocumento: "12345678000190", vencimento: "2026-11-20" })] });
  assert.equal(contratosSemFaturamento([contrato()], outroMes, mes).length, 1);
});

test("contrato encerrado, fora da vigência ou anual fora do mês de cobrança não entra", () => {
  assert.equal(contratosSemFaturamento([contrato({ status: "encerrado" })], [], mes).length, 0);
  assert.equal(contratosSemFaturamento([contrato({ meses: 2 })], [], mes).length, 0);
  assert.equal(contratosSemFaturamento([contrato({ periodicidade: "anual" })], [], mes).length, 0);
  assert.equal(contratosSemFaturamento([contrato({ periodicidade: "anual", mesInicial: 11 })], [], mes).length, 1);
});
