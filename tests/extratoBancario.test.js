import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseValor, parseData, lerOFX, lerCSV, lerExtrato, chaveDoMovimento, separarNovos, montarMovimentos,
  candidatosDoMovimento, analisarExtrato, resumoDoExtrato,
} from "../src/lib/extratoBancario.js";

test("valores brasileiros e de OFX", () => {
  assert.equal(parseValor("1.234,56"), 1234.56);
  assert.equal(parseValor("-1.234,56"), -1234.56);
  assert.equal(parseValor("R$ 50,00"), 50);
  assert.equal(parseValor("(50,00)"), -50);
  assert.equal(parseValor("1234.56"), 1234.56);
  assert.equal(parseValor("1.234"), 1234);
  assert.equal(parseValor("12.5"), 12.5);
  assert.equal(parseValor("-1234.56", { decimalPonto: true }), -1234.56);
  assert.equal(parseValor("1,234.56"), 1234.56);
  assert.equal(parseValor(""), null);
  assert.equal(parseValor("abc"), null);
});

test("datas em vários formatos; inválida vira vazio", () => {
  assert.equal(parseData("10/12/2026"), "2026-12-10");
  assert.equal(parseData("10/12/26"), "2026-12-10");
  assert.equal(parseData("2026-12-10"), "2026-12-10");
  assert.equal(parseData("20261210120000[-3:BRT]"), "2026-12-10");
  assert.equal(parseData("31/02/2026"), "");
  assert.equal(parseData("nada"), "");
});

const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261203120000[-3:BRT]
<TRNAMT>590.00
<FITID>A1
<MEMO>PIX RECEBIDO MENDES ADVOCACIA
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205
<TRNAMT>-120.50
<FITID>A2
<NAME>TARIFA
</STMTTRN>
<STMTTRN>
<DTPOSTED>lixo
<TRNAMT>10
<FITID>A3
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test("OFX: lê créditos e débitos, ignora e avisa o movimento inválido", () => {
  const r = lerOFX(OFX);
  assert.deepEqual(r.movimentos, [
    { data: "2026-12-03", valor: 590, descricao: "PIX RECEBIDO MENDES ADVOCACIA", fitid: "A1" },
    { data: "2026-12-05", valor: -120.5, descricao: "TARIFA", fitid: "A2" },
  ]);
  assert.equal(r.erros.length, 1);
  assert.equal(lerExtrato(OFX).movimentos.length, 2);
  assert.equal(lerOFX("não é ofx").movimentos.length, 0);
});

test("CSV com coluna Valor e separador ;", () => {
  const csv = "Data;Histórico;Valor\n03/12/2026;PIX MENDES;590,00\n05/12/2026;TARIFA;-120,50\n99/99/2026;X;1,00";
  const r = lerCSV(csv);
  assert.deepEqual(r.movimentos.map((m) => [m.data, m.valor, m.descricao]), [["2026-12-03", 590, "PIX MENDES"], ["2026-12-05", -120.5, "TARIFA"]]);
  assert.equal(r.erros.length, 1);
});

test("CSV com Crédito/Débito e aspas com vírgula", () => {
  const csv = 'Data,Descrição,Crédito,Débito\n03/12/2026,"PIX, MENDES",590.00,\n05/12/2026,TARIFA,,120.50';
  const r = lerCSV(csv);
  assert.deepEqual(r.movimentos.map((m) => [m.valor, m.descricao]), [[590, "PIX, MENDES"], [-120.5, "TARIFA"]]);
});

test("CSV com coluna Tipo D/C inverte o sinal quando preciso", () => {
  const r = lerCSV("Data;Descrição;Valor;Tipo\n03/12/2026;A;100,00;C\n04/12/2026;B;50,00;D");
  assert.deepEqual(r.movimentos.map((m) => m.valor), [100, -50]);
});

test("CSV sem colunas obrigatórias dá erro claro", () => {
  const r = lerCSV("Foo;Bar\n1;2");
  assert.equal(r.movimentos.length, 0);
  assert.match(r.erros[0], /colunas obrigatórias/);
});

test("duplicidade: mesmo FITID não entra de novo; sem FITID, igual na mesma conta também não", () => {
  const lidos = lerOFX(OFX).movimentos;
  const { novos } = separarNovos([], lidos, "cx");
  const existentes = montarMovimentos(novos, { unidadeId: "u", contaId: "cx" });
  const de = separarNovos(existentes, lidos, "cx");
  assert.equal(de.novos.length, 0);
  assert.equal(de.duplicados.length, 2);
  // outra conta não é duplicata
  assert.equal(separarNovos(existentes, lidos, "outra").novos.length, 2);

  const sem = [{ data: "2026-12-03", valor: -10, descricao: "CAFE", fitid: "" }];
  const ex2 = montarMovimentos(separarNovos([], sem, "cx").novos, { unidadeId: "u", contaId: "cx" });
  assert.equal(separarNovos(ex2, sem, "cx").novos.length, 0);
});

test("dois movimentos idênticos no mesmo arquivo (sem FITID) são dois; reimportar não duplica nenhum", () => {
  const dois = [{ data: "2026-12-03", valor: -10, descricao: "CAFE", fitid: "" }, { data: "2026-12-03", valor: -10, descricao: "CAFE", fitid: "" }];
  const { novos } = separarNovos([], dois, "cx");
  assert.equal(novos.length, 2);
  assert.notEqual(novos[0].chave, novos[1].chave);
  const ex = montarMovimentos(novos, { unidadeId: "u", contaId: "cx" });
  const again = separarNovos(ex, dois, "cx");
  assert.equal(again.novos.length, 0);
  assert.equal(again.duplicados.length, 2);
});

test("chave usa FITID quando existe", () => {
  assert.equal(chaveDoMovimento("cx", { fitid: "Z9", data: "2026-12-03", valor: 1, descricao: "x" }), "cx|fitid:Z9");
});

const pago = (id, extra) => ({
  id, tipo: "entrada", status: "pago", valor: 590, contaId: "cx", clienteNome: "Mendes Advocacia", mes: 11, ano: 2026,
  data: "03/12/2026", dataPagamento: "03/12/2026", categoria: "Receita Operacional Bruta", ...extra,
});
const mov = (id, extra) => ({ id, contaId: "cx", data: "2026-12-03", descricao: "PIX RECEBIDO MENDES ADVOCACIA", valor: 590, estado: "pendente", ...extra });

test("candidato: mesmo valor, sentido, conta e data próxima; pontua nome e dia", () => {
  const [c] = candidatosDoMovimento(mov("m1"), [pago("a")]);
  assert.equal(c.lancamento.id, "a");
  assert.equal(c.score, 100); // 50 + 30 dia + 20 nome
  assert.ok(c.motivos.includes("nome do cliente no histórico"));
});

test("candidato descartado: outro valor, outro sentido, outra conta, longe, já conferido, teste, não pago", () => {
  const m = mov("m1");
  const ls = [
    pago("v", { valor: 600 }), pago("s", { tipo: "saida" }), pago("c", { contaId: "outra" }),
    pago("d", { dataPagamento: "20/12/2026", data: "20/12/2026" }), pago("k", { conferidoExtrato: true }),
    pago("t", { teste: true }), pago("p", { status: "previsto" }),
  ];
  assert.deepEqual(candidatosDoMovimento(m, ls), []);
});

test("débito casa com saída, não com entrada", () => {
  const m = mov("m1", { valor: -120.5, descricao: "TARIFA" });
  const ls = [pago("e", { valor: 120.5 }), pago("s", { tipo: "saida", valor: 120.5, clienteNome: "" })];
  assert.deepEqual(candidatosDoMovimento(m, ls).map((c) => c.lancamento.id), ["s"]);
});

test("análise: par seguro só com candidato único e sem concorrência", () => {
  const lancs = [pago("a"), pago("b", { clienteNome: "Outro Cliente" })];
  // dois lançamentos iguais disputam o mesmo movimento: nenhum é seguro
  let r = analisarExtrato([mov("m1")], lancs, { contaId: "cx" });
  assert.equal(r.itens[0].candidatos.length, 2);
  assert.equal(r.itens[0].seguro, false);
  // um lançamento só: seguro
  r = analisarExtrato([mov("m1")], [pago("a")], { contaId: "cx" });
  assert.equal(r.itens[0].seguro, true);
  // um lançamento serve a dois movimentos: nenhum é seguro
  r = analisarExtrato([mov("m1"), mov("m2", { data: "2026-12-04" })], [pago("a")], { contaId: "cx" });
  assert.deepEqual(r.itens.map((i) => i.seguro), [false, false]);
});

test("análise: lançamento já usado por movimento conciliado não é oferecido de novo", () => {
  const r = analisarExtrato([mov("m1", { estado: "conciliado", lancamentoId: "a" }), mov("m2")], [pago("a")], { contaId: "cx" });
  assert.equal(r.itens.find((i) => i.mov.id === "m2").candidatos.length, 0);
});

test("análise: lançamento pago do período sem movimento no extrato", () => {
  const lancs = [pago("a"), pago("b", { valor: 77, clienteNome: "X" }), pago("c", { dataPagamento: "03/01/2027", data: "03/01/2027", mes: 0, ano: 2027 })];
  const r = analisarExtrato([mov("m1")], lancs, { contaId: "cx", periodo: "2026-12" });
  assert.deepEqual(r.semMovimento.map((l) => l.id), ["a", "b"]);
});

test("análise respeita conta e período", () => {
  const ms = [mov("m1"), mov("m2", { contaId: "outra" }), mov("m3", { data: "2027-01-03" })];
  const r = analisarExtrato(ms, [], { contaId: "cx", periodo: "2026-12" });
  assert.deepEqual(r.itens.map((i) => i.mov.id), ["m1"]);
});

test("resumo do extrato ignora movimentos ignorados nos totais", () => {
  const ms = [mov("a", { valor: 100 }), mov("b", { valor: -30, estado: "conciliado" }), mov("c", { valor: 999, estado: "ignorado" })];
  assert.deepEqual(resumoDoExtrato(ms), { total: 3, pendentes: 1, conciliados: 1, ignorados: 1, entradas: 100, saidas: 30, movimento: 70 });
});
