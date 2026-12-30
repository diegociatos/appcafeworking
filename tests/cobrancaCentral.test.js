import { test } from "node:test";
import assert from "node:assert/strict";
import { ABAS_COBRANCA, SO_PELA_CENTRAL, abaCobrancaDe, ehTelaDaCentral, acharParcelaAberta } from "../src/lib/cobrancaCentral.js";
import { montarMenuLateral } from "../src/lib/menuLateral.js";

const prev = (id, extra) => ({ id, tipo: "entrada", status: "previsto", valor: 590, mes: 11, ano: 2026, clienteId: "c1", ...extra });

test("as abas da Central apontam para telas que já existem, sem repetir destino", () => {
  assert.deepEqual(ABAS_COBRANCA.map((a) => a.id), ["central", "inadimplencia", "boletos", "cobrancas", "online", "comunicacoes"]);
  const destinos = ABAS_COBRANCA.map((a) => `${a.page}:${a.finTab || ""}`);
  assert.equal(new Set(destinos).size, destinos.length);
});

test("abaCobrancaDe reconhece cada tela da Central e ignora o resto", () => {
  assert.equal(abaCobrancaDe("financeiro", "central"), "central");
  assert.equal(abaCobrancaDe("financeiro", "inadimplencia"), "inadimplencia");
  assert.equal(abaCobrancaDe("boletos", undefined), "boletos");
  assert.equal(abaCobrancaDe("cobrancas", undefined), "cobrancas");
  assert.equal(abaCobrancaDe("financeiro", "online"), "online");
  assert.equal(abaCobrancaDe("financeiro", "receber"), null);
  assert.equal(abaCobrancaDe("crm", undefined), null);
  // Falhas de Envio é atalho: a tela dela (Comunicações) não ganha a barra
  assert.equal(ehTelaDaCentral("financeiro", "confirmacoes"), false);
  assert.equal(ehTelaDaCentral("financeiro", "central"), true);
});

test("parcela em aberto do mesmo cliente e valor é achada; outras não", () => {
  const ls = [
    prev("a"),
    prev("b", { clienteId: "c2" }),            // outro cliente
    prev("c", { valor: 600 }),                 // outro valor
    prev("d", { cobrancaId: "cob1" }),         // já tem cobrança
    prev("e", { boletoId: "bol1" }),           // já tem boleto
    prev("f", { status: "pago" }),             // já paga
    prev("g", { teste: true }),                // teste
    prev("h", { tipo: "saida" }),              // não é receita
    prev("i", { mes: 10 }),                    // competência mais antiga
  ];
  assert.deepEqual(acharParcelaAberta(ls, { clienteId: "c1", valor: "590" }).map((l) => l.id), ["i", "a"]);
});

test("sem cliente ou sem valor não há parcela candidata (cobrança avulsa)", () => {
  const ls = [prev("a")];
  assert.deepEqual(acharParcelaAberta(ls, { clienteId: "", valor: 590 }), []);
  assert.deepEqual(acharParcelaAberta(ls, { clienteId: "c1", valor: 0 }), []);
  assert.deepEqual(acharParcelaAberta(undefined, { clienteId: "c1", valor: 590 }), []);
});

test("valor com centavos de ponto flutuante ainda casa", () => {
  const ls = [prev("a", { valor: 0.1 + 0.2 })];
  assert.equal(acharParcelaAberta(ls, { clienteId: "c1", valor: 0.3 }).length, 1);
});

const FIN = ["central", "inadimplencia", "online", "visao", "receber"].map((id) => ({ id, label: id }));
const nav = (ids) => [{ id: "x", label: "x", itens: ids.map((id) => ({ id, label: id })) }];
const chaves = (menu) => menu.flatMap((g) => g.itens).map((i) => i.finTab || i.page);

test("no menu, a Central substitui as quatro telas que viraram abas dela", () => {
  const menu = montarMenuLateral(nav(["financeiro", "boletos", "cobrancas", "notafiscal"]), FIN);
  const k = chaves(menu);
  assert.ok(k.includes("central"));
  for (const id of [...SO_PELA_CENTRAL.paginas, ...SO_PELA_CENTRAL.abas]) assert.equal(k.includes(id), false, id);
  assert.ok(k.includes("notafiscal") && k.includes("receber"));
});

test("sem a Central (perfil sem Financeiro), Boletos e Cartão/PIX continuam no menu", () => {
  const k = chaves(montarMenuLateral(nav(["boletos", "cobrancas"]), FIN));
  assert.deepEqual(k.sort(), ["boletos", "cobrancas"]);
});
