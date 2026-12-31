import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ACOES, MATRIZ, ENTIDADES, ENTIDADES_SO_GESTAO, ENTIDADES_ESCRITA_SO_GESTAO, MODULOS_FINANCEIROS,
  modulosDoPapel, podeAcao, podeLerEntidade, podeGravarEntidade,
} from "../src/lib/permissoes.js";
import { PERFIS } from "../src/lib/storeSeeds.js";

test("a matriz cobre exatamente os módulos de cada perfil (menu e matriz não divergem)", () => {
  for (const papel of Object.keys(PERFIS)) {
    const doPerfil = [...(PERFIS[papel].modules || [])].sort();
    assert.deepEqual(modulosDoPapel(papel).sort(), doPerfil, papel);
  }
});

test("só master, financeiro e administrador executam ações financeiras", () => {
  for (const papel of Object.keys(MATRIZ)) {
    const temFin = modulosDoPapel(papel).some((m) => podeAcao(papel, m, "financeiro"));
    assert.equal(temFin, ["master", "financeiro"].includes(papel), papel);
  }
});

test("recepção, contabilidade e cliente não chegam ao dinheiro", () => {
  for (const papel of ["recepcao", "contabilidade", "cliente", "sem_acesso"]) {
    for (const m of [...MODULOS_FINANCEIROS, "equipe", "auditoria", "unidades"]) {
      assert.equal(podeAcao(papel, m, "ver"), false, `${papel} → ${m}`);
    }
  }
});

test("excluir, aprovar e exportar exigem nível de gestão", () => {
  assert.equal(podeAcao("recepcao", "clientes", "criar"), true);
  assert.equal(podeAcao("recepcao", "clientes", "editar"), true);
  assert.equal(podeAcao("recepcao", "clientes", "excluir"), false);
  assert.equal(podeAcao("recepcao", "reservas", "aprovar"), false);
  assert.equal(podeAcao("recepcao", "reservas", "exportar"), false);
  assert.equal(podeAcao("master", "clientes", "excluir"), true);
  assert.equal(podeAcao("financeiro", "financeiro", "exportar"), true);
  assert.equal(podeAcao("financeiro", "planos", "excluir"), false);
});

test("ação desconhecida ou módulo desconhecido nunca é permitido", () => {
  assert.equal(podeAcao("master", "clientes", "inventada"), false);
  assert.equal(podeAcao("master", "nao_existe", "ver"), false);
  assert.equal(podeAcao("papel_que_nao_existe", "clientes", "ver"), false);
  assert.ok(ACOES.includes("financeiro") && ACOES.includes("exportar"));
});

test("entidades de dinheiro e contrato: recepção não lê nem grava", () => {
  for (const e of ["contratos", "contas", "patrimonio", "fornecedores", "lancamentos"]) {
    assert.equal(podeLerEntidade("recepcao", e), false, e);
    assert.equal(podeGravarEntidade("recepcao", e, {}), false, e);
    for (const papel of ["master", "financeiro", "franqueador"]) {
      assert.equal(podeLerEntidade(papel, e), true, `${papel} lê ${e}`);
      assert.equal(podeGravarEntidade(papel, e, {}), true, `${papel} grava ${e}`);
    }
  }
});

test("lançamentos da operação (reserva, cafeteria, loja, estoque) a recepção grava; o resto não", () => {
  for (const origem of ["reserva", "reserva-complemento", "cafeteria", "cafeteria-cmv", "loja", "loja-cmv", "compra-estoque"]) {
    assert.equal(podeGravarEntidade("recepcao", "lancamentos", { origem }), true, origem);
  }
  assert.equal(podeGravarEntidade("recepcao", "lancamentos", { origem: "contrato" }), false);
  assert.equal(podeGravarEntidade("recepcao", "lancamentos", {}), false);
  assert.equal(podeGravarEntidade("recepcao", "lancamentos", null), false);
});

test("configuração: a equipe lê, só a gestão grava", () => {
  for (const e of ["planos", "planoContas", "configVenda", "cobrancaTemplate", "notificacaoPrefs", "metasComerciais", "funcionamento"]) {
    assert.equal(podeLerEntidade("recepcao", e), true, e);
    assert.equal(podeGravarEntidade("recepcao", e, {}), false, e);
    assert.equal(podeGravarEntidade("master", e, {}), true, e);
  }
});

test("operação do dia a dia: toda a equipe lê e grava", () => {
  for (const e of ["reservas", "salas", "estoque", "pedidos", "correspondencias", "leads", "crmEtapas", "crmOrigens"]) {
    for (const papel of ["recepcao", "master", "financeiro"]) {
      assert.equal(podeLerEntidade(papel, e), true, `${papel} ${e}`);
      assert.equal(podeGravarEntidade(papel, e, {}), true, `${papel} ${e}`);
    }
  }
});

test("quem não é equipe (cliente, contabilidade, sem acesso) não grava nada no app_state", () => {
  for (const papel of ["cliente", "contabilidade", "sem_acesso"]) {
    for (const e of Object.keys(ENTIDADES)) {
      assert.equal(podeGravarEntidade(papel, e, { origem: "reserva" }), false, `${papel} ${e}`);
      assert.equal(podeLerEntidade(papel, e), false, `${papel} ${e}`);
    }
  }
});

test("entidade desconhecida: a matriz não concede", () => {
  assert.equal(podeGravarEntidade("master", "inventada", {}), false);
  assert.equal(podeLerEntidade("master", "inventada"), false);
});

// A migration (ainda não aplicada) e a matriz têm de listar as mesmas entidades.
test("a migration de permissões lista as mesmas entidades da matriz", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261230130000_app_state_permissoes.sql", import.meta.url), "utf8");
  const lista = (re) => [...sql.matchAll(re)].map((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort().join(","));
  const dados = lista(/entity not in \(([^)]*'contratos'[^)]*)\)/g);
  const config = lista(/entity not in \(([^)]*'planos'[^)]*)\)/g);
  assert.ok(dados.length >= 1 && config.length >= 1);
  for (const d of dados) assert.equal(d, [...ENTIDADES_SO_GESTAO].sort().join(","));
  for (const c of config) assert.equal(c, [...ENTIDADES_ESCRITA_SO_GESTAO].sort().join(","));
});

test("a migration só acrescenta: nada de apagar, alterar tabela ou mexer em dado", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261230130000_app_state_permissoes.sql", import.meta.url), "utf8");
  const codigo = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
  for (const proibido of ["delete from", "drop table", "drop policy", "alter table", "update public", "truncate", "insert into"]) {
    assert.equal(codigo.includes(proibido), false, proibido);
  }
  assert.equal((codigo.match(/create policy/g) || []).length, 4);
  assert.equal((codigo.match(/as restrictive/g) || []).length, 4);
});
