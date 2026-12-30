import { test } from "node:test";
import assert from "node:assert/strict";
import { montarMenuLateral, itemAtivo, GRUPOS_MENU } from "../src/lib/menuLateral.js";

// Telas que viraram abas da Central de Cobranças: saem do menu, mas seguem existindo (ver cobrancaCentral.test.js).
const ABAS_DA_CENTRAL = ["boletos", "cobrancas", "inadimplencia", "online"];

const FIN_IDS = [
  "visao", "faturamento", "extrato", "transferencias", "conciliacao", "inconsistencias", "receber", "pagar",
  "inadimplencia", "central", "contratos", "confirmacoes", "controladoria", "dre", "provisao", "recebimentos", "online",
  "bancos", "fornecedores", "categorias", "anexos", "lixeira",
];
const fin = FIN_IDS.map((id) => ({ id, label: id })).concat([{ id: "repasses", label: "Meus repasses", soParceiro: true }]);

const p = (id, label = id) => ({ id, label });
const nav = (ids) => [{ id: "x", label: "x", itens: ids.map((id) => p(id)) }];

const MASTER = [
  "painel_parceiro", "minha_unidade_parceira", "conversas_unidade", "dash", "pendencias", "equipe", "crm", "planos", "assinaturas", "aberturas",
  "unidades", "salas", "patrimonio", "reservas", "corresp", "impressoes", "pdv", "kds", "catalogo", "estoque", "clientes",
  "financeiro", "controladoria_grupo", "boletos", "cobrancas", "notafiscal", "eventos", "auditoria",
];
const RECEPCAO = ["painel_parceiro", "conversas_unidade", "pendencias", "salas", "reservas", "pdv", "kds", "catalogo", "estoque", "crm", "assinaturas", "aberturas", "corresp", "impressoes", "clientes"];

const grupo = (menu, id) => menu.find((g) => g.id === id);
const todos = (menu) => menu.flatMap((g) => g.itens);
const ids = (g) => g.itens.map((i) => i.finTab || i.page);

test("o menu da equipe tem os grupos pedidos, na ordem", () => {
  const menu = montarMenuLateral(nav(MASTER), fin);
  assert.deepEqual(
    menu.map((g) => g.label),
    ["", "Clientes e Contratos", "Comercial", "Operação", "Financeiro", "Cafeteria", "Administrativo", "Configurações"],
  );
  assert.deepEqual(GRUPOS_MENU.map((g) => g.id), ["principal", "clientes", "comercial", "operacao", "financeiro", "cafeteria", "administrativo", "configuracoes", "preview"]);
});

test("cada tela e cada aba do Financeiro aparece exatamente uma vez", () => {
  const menu = montarMenuLateral(nav(MASTER), fin);
  const itens = todos(menu);
  for (const id of MASTER.filter((x) => x !== "financeiro")) assert.equal(itens.filter((i) => i.page === id && !i.finTab).length, ABAS_DA_CENTRAL.includes(id) ? 0 : 1, id);
  for (const id of FIN_IDS) assert.equal(itens.filter((i) => i.finTab === id).length, ABAS_DA_CENTRAL.includes(id) ? 0 : 1, id);
  assert.equal(new Set(itens.map((i) => i.key)).size, itens.length);
});

test("a tela Financeiro vira as abas dela; nunca aparece como item solto", () => {
  const itens = todos(montarMenuLateral(nav(MASTER), fin));
  assert.equal(itens.some((i) => i.page === "financeiro" && !i.finTab), false);
});

test("cada assunto fica no grupo certo", () => {
  const menu = montarMenuLateral(nav(MASTER), fin);
  assert.deepEqual(ids(grupo(menu, "principal")), ["painel_parceiro", "dash", "pendencias"]);
  assert.deepEqual(ids(grupo(menu, "clientes")), ["clientes", "contratos", "assinaturas", "conversas_unidade"]);
  assert.deepEqual(ids(grupo(menu, "comercial")), ["crm", "planos", "aberturas"]);
  assert.deepEqual(ids(grupo(menu, "operacao")), ["salas", "reservas", "corresp", "impressoes", "eventos"]);
  assert.deepEqual(ids(grupo(menu, "cafeteria")), ["pdv", "kds", "catalogo", "estoque"]);
  assert.deepEqual(ids(grupo(menu, "configuracoes")), ["confirmacoes", "lixeira"]);
  const adm = ids(grupo(menu, "administrativo"));
  for (const x of ["minha_unidade_parceira", "unidades", "equipe", "fornecedores", "bancos", "categorias", "patrimonio", "auditoria"]) assert.ok(adm.includes(x), x);
  const fi = ids(grupo(menu, "financeiro"));
  for (const x of ["controladoria_grupo", "controladoria", "receber", "faturamento", "notafiscal", "central", "pagar", "extrato", "conciliacao", "dre"]) assert.ok(fi.includes(x), x);
  assert.ok(fi.indexOf("receber") < fi.indexOf("central") && fi.indexOf("central") < fi.indexOf("pagar") && fi.indexOf("pagar") < fi.indexOf("conciliacao"));
});

test("telas que ainda não existem (metas, permissões, fechamento de caixa) ficam ocultas", () => {
  const rotulos = todos(montarMenuLateral(nav(MASTER), fin)).map((i) => String(i.label).toLowerCase()).join("|");
  for (const nome of ["metas", "permiss", "fechamento de caixa"]) assert.equal(rotulos.includes(nome), false, nome);
});

test("nomes do menu novo", () => {
  const itens = todos(montarMenuLateral([{ id: "x", label: "x", itens: [p("dash", "Dashboard"), p("pendencias", "Pendências"), p("assinaturas", "Assinaturas e contratos"), p("financeiro")] }], fin));
  const rotulo = (k) => itens.find((i) => i.key === k)?.label;
  assert.equal(rotulo("dash"), "Painel Executivo");
  assert.equal(rotulo("assinaturas"), "Assinaturas do Site");
  assert.equal(itens.find((i) => i.key === "pendencias")?.label, "Central de Pendências");
  assert.equal(rotulo("financeiro:confirmacoes"), "Notificações e Comunicações");
  assert.equal(rotulo("financeiro:conciliacao"), "Conciliação Bancária");
});

test("o menu só reorganiza: não cria acesso que o perfil não tem", () => {
  const recepcao = montarMenuLateral(nav(RECEPCAO), fin);
  const permitidas = new Set(RECEPCAO);
  for (const i of todos(recepcao)) assert.ok(permitidas.has(i.page) && !i.finTab, i.key);
  assert.equal(todos(recepcao).length, RECEPCAO.length);
  assert.equal(grupo(recepcao, "financeiro"), undefined);
  assert.equal(grupo(recepcao, "administrativo"), undefined);
});

test("quem não tem o Financeiro não ganha as abas dele, mesmo com a lista de abas à mão", () => {
  const menu = montarMenuLateral(nav(["dash", "boletos"]), fin);
  assert.equal(todos(menu).some((i) => i.finTab), false);
  assert.deepEqual(todos(menu).map((i) => i.page), ["dash", "boletos"]);
});

test("Meus repasses só em unidade parceira", () => {
  const tem = (ehParceira) => todos(montarMenuLateral(nav(MASTER), fin, { ehParceira })).some((i) => i.finTab === "repasses");
  assert.equal(tem(false), false);
  assert.equal(tem(true), true);
});

test("parceira com Financeiro e sem Boletos não ganha Boletos", () => {
  const menu = montarMenuLateral(nav(["financeiro"]), fin, { ehParceira: true });
  assert.equal(todos(menu).some((i) => ["boletos", "cobrancas", "notafiscal", "clientes"].includes(i.page) && !i.finTab), false);
});

test("tela nova do Financeiro fora do mapa cai no fim do Financeiro em vez de sumir", () => {
  const menu = montarMenuLateral(nav(MASTER), [...fin, { id: "futura", label: "Futura" }]);
  const fi = grupo(menu, "financeiro").itens;
  assert.equal(fi[fi.length - 1].finTab, "futura");
});

test("tela nova fora do mapa cai em Administrativo em vez de sumir", () => {
  const menu = montarMenuLateral(nav([...MASTER, "tela_nova"]), fin);
  assert.ok(grupo(menu, "administrativo").itens.some((i) => i.page === "tela_nova"));
});

test("grupo que ficou vazio não aparece", () => {
  const menu = montarMenuLateral(nav(["reservas"]), fin);
  assert.deepEqual(menu.map((g) => g.id), ["operacao"]);
});

test("dentro de qualquer tela da Central de Cobranças, o item Central fica marcado", () => {
  const central = { page: "financeiro", finTab: "central" };
  assert.equal(itemAtivo(central, "boletos", undefined), true);
  assert.equal(itemAtivo(central, "cobrancas", undefined), true);
  assert.equal(itemAtivo(central, "financeiro", "inadimplencia"), true);
  assert.equal(itemAtivo(central, "financeiro", "online"), true);
  assert.equal(itemAtivo(central, "financeiro", "dre"), false);
});

test("itemAtivo distingue as abas do Financeiro", () => {
  const item = { page: "financeiro", finTab: "dre" };
  assert.equal(itemAtivo(item, "financeiro", "dre"), true);
  assert.equal(itemAtivo(item, "financeiro", "visao"), false);
  assert.equal(itemAtivo(item, "boletos", "dre"), false);
  assert.equal(itemAtivo({ page: "boletos" }, "boletos", "dre"), true);
});

test("os ids de tela e de aba não mudam (links antigos continuam valendo)", () => {
  const itens = todos(montarMenuLateral(nav(MASTER), fin));
  assert.ok(itens.some((i) => i.page === "financeiro" && i.finTab === "central"));
  assert.ok(itens.some((i) => i.page === "notafiscal" && !i.finTab));
  assert.ok(itens.every((i) => i.key && i.page));
});
