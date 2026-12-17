import { test } from "node:test";
import assert from "node:assert/strict";
import { montarMenuLateral, itemAtivo } from "../src/lib/menuLateral.js";

const fin = [
  "visao", "faturamento", "pendencias", "extrato", "conciliacao", "receber", "pagar", "inadimplencia",
  "central", "contratos", "confirmacoes", "controladoria", "dre", "provisao", "recebimentos", "online",
  "bancos", "categorias", "anexos", "lixeira",
].map((id) => ({ id, label: id })).concat([{ id: "repasses", label: "Meus repasses", soParceiro: true }]);

const completo = [
  { id: "principal", label: "", itens: [{ id: "dash", label: "Dashboard" }] },
  { id: "relacionamento", label: "Relacionamento", itens: [{ id: "clientes", label: "Clientes" }] },
  { id: "financeiro", label: "Financeiro", itens: [
    { id: "financeiro", label: "Financeiro" }, { id: "boletos", label: "Boletos" },
    { id: "cobrancas", label: "Cobranças (cartão/PIX)" }, { id: "notafiscal", label: "Notas Fiscais" },
  ] },
];

const grupo = (menu, id) => menu.find((g) => g.id === id);
const todos = (menu) => menu.flatMap((g) => g.itens);

test("Recebimentos junta telas do Financeiro e telas próprias, na ordem combinada", () => {
  const menu = montarMenuLateral(completo, fin, { ehParceira: false });
  assert.deepEqual(
    grupo(menu, "recebimentos").itens.map((i) => i.finTab || i.page),
    ["faturamento", "receber", "contratos", "central", "inadimplencia", "boletos", "cobrancas", "clientes"],
  );
});

test("toda tela do Financeiro aparece exatamente uma vez", () => {
  const menu = montarMenuLateral(completo, fin, { ehParceira: false });
  for (const s of fin.filter((s) => !s.soParceiro)) {
    assert.equal(todos(menu).filter((i) => i.finTab === s.id).length, 1, s.id);
  }
});

test("nenhuma tela de entrada some nem duplica", () => {
  const menu = montarMenuLateral(completo, fin, { ehParceira: false });
  for (const id of ["dash", "clientes", "boletos", "cobrancas", "notafiscal"]) {
    assert.equal(todos(menu).filter((i) => i.page === id).length, 1, id);
  }
  assert.equal(new Set(todos(menu).map((i) => i.key)).size, todos(menu).length);
});

test("Meus repasses só em unidade parceira", () => {
  const tem = (ehParceira) => todos(montarMenuLateral(completo, fin, { ehParceira })).some((i) => i.finTab === "repasses");
  assert.equal(tem(false), false);
  assert.equal(tem(true), true);
});

test("quem não tem o Financeiro (recepção) vê os mesmos grupos e itens", () => {
  const recepcao = [
    { id: "operacao", label: "Operação", itens: [{ id: "reservas", label: "Reservas" }, { id: "pdv", label: "Cafeteria · PDV" }] },
    { id: "relacionamento", label: "Relacionamento", itens: [{ id: "clientes", label: "Clientes" }] },
  ];
  const menu = montarMenuLateral(recepcao, fin, { ehParceira: false });
  assert.deepEqual(menu.map((g) => [g.id, g.itens.map((i) => i.page)]), [["operacao", ["reservas", "pdv"]], ["relacionamento", ["clientes"]]]);
  assert.ok(todos(menu).every((i) => i.key && i.sigla && !i.finTab));
});

test("parceira com Financeiro e sem Boletos não ganha Boletos", () => {
  const nav = [{ id: "financeiro", label: "Financeiro", itens: [{ id: "financeiro", label: "Financeiro" }] }];
  const menu = montarMenuLateral(nav, fin, { ehParceira: true });
  assert.equal(todos(menu).some((i) => ["boletos", "cobrancas", "notafiscal", "clientes"].includes(i.page)), false);
});

test("tela nova do Financeiro fora do mapa cai em Conferência em vez de sumir", () => {
  const menu = montarMenuLateral(completo, [...fin, { id: "futura", label: "Futura" }], { ehParceira: false });
  assert.ok(grupo(menu, "conferencia").itens.some((i) => i.finTab === "futura"));
});

test("grupo que ficou vazio não aparece", () => {
  const menu = montarMenuLateral(completo, fin, { ehParceira: false });
  assert.ok(menu.every((g) => g.itens.length));
  assert.equal(grupo(menu, "financeiro"), undefined);
});

test("itemAtivo distingue as abas do Financeiro", () => {
  const item = { page: "financeiro", finTab: "dre" };
  assert.equal(itemAtivo(item, "financeiro", "dre"), true);
  assert.equal(itemAtivo(item, "financeiro", "visao"), false);
  assert.equal(itemAtivo(item, "boletos", "dre"), false);
  assert.equal(itemAtivo({ page: "boletos" }, "boletos", "dre"), true);
});
