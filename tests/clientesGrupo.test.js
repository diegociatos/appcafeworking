import test from "node:test";
import assert from "node:assert/strict";
import { acharDuplicidade, grupoDoCliente, gruposDaUnidade, vincularAoGrupo, desvincularDoGrupo, irmaosDoGrupo } from "../src/lib/clientesGrupo.js";

const C = [
  { id: "c1", unidadeId: "u1", nome: "Mendes Advocacia", cnpj: "11.222.333/0001-81" },
  { id: "c2", unidadeId: "u1", nome: "Mendes Participações", cnpj: "52998224725" },
  { id: "c3", unidadeId: "u2", nome: "Outra Empresa", cnpj: "11222333000181" },
  { id: "c4", unidadeId: "u1", nome: "Sem Documento" },
];
const AGORA = "2026-12-31T10:00:00.000Z";

test("duplicidade: mesmo CPF/CNPJ na mesma unidade bloqueia, mesmo com máscara diferente", () => {
  const r = acharDuplicidade(C, { unidadeId: "u1", nome: "Qualquer", cnpj: "11222333000181" });
  assert.equal(r.bloqueio.id, "c1");
});

test("duplicidade: mesmo documento em outra unidade só avisa; mesmo nome na unidade só avisa", () => {
  const outraUnidade = acharDuplicidade(C, { unidadeId: "u3", nome: "Nova", cnpj: "11.222.333/0001-81" });
  assert.equal(outraUnidade.bloqueio, null);
  assert.deepEqual(outraUnidade.avisos.map((a) => a.tipo), ["documento_outra_unidade", "documento_outra_unidade"]);
  const nome = acharDuplicidade(C, { unidadeId: "u1", nome: "  MENDES   advocacia ", cnpj: "" });
  assert.equal(nome.bloqueio, null);
  assert.deepEqual(nome.avisos.map((a) => [a.tipo, a.cliente.id]), [["nome", "c1"]]);
});

test("duplicidade: editar o próprio cadastro não conta como duplicado; sem documento e nome curto não acusam", () => {
  assert.equal(acharDuplicidade(C, { id: "c1", unidadeId: "u1", nome: "Mendes Advocacia", cnpj: "11222333000181" }).bloqueio, null);
  assert.deepEqual(acharDuplicidade(C, { unidadeId: "u1", nome: "Zé", cnpj: "" }), { bloqueio: null, avisos: [] });
});

test("grupo: cria, entra em grupo existente (mesmo nome sem diferenciar maiúsculas) e tira de outro grupo", () => {
  let g = vincularAoGrupo([], { unidadeId: "u1", clienteId: "c1", novoNome: "Grupo Mendes", agora: AGORA, autor: "Ana" });
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].clienteIds, ["c1"]);
  assert.equal(g[0].atualizadoPor, "Ana");
  g = vincularAoGrupo(g, { unidadeId: "u1", clienteId: "c2", novoNome: "  grupo   MENDES ", agora: AGORA });
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].clienteIds, ["c1", "c2"]);
  // c2 muda para outro grupo: sai do primeiro; o primeiro continua com c1
  g = vincularAoGrupo(g, { unidadeId: "u1", clienteId: "c2", novoNome: "Outro Grupo", agora: "2026-12-31T11:00:00.000Z" });
  assert.equal(g.length, 2);
  assert.deepEqual(grupoDoCliente(g, "c2").nome, "Outro Grupo");
  assert.deepEqual(grupoDoCliente(g, "c1").clienteIds, ["c1"]);
});

test("grupo: precisa de nome ou grupo; grupo vazio some ao desvincular; grupos de unidades não se misturam", () => {
  assert.throws(() => vincularAoGrupo([], { unidadeId: "u1", clienteId: "c1", novoNome: "  ", agora: AGORA }), /Escolha um grupo/);
  const g = vincularAoGrupo([], { unidadeId: "u1", clienteId: "c1", novoNome: "G", agora: AGORA });
  assert.deepEqual(desvincularDoGrupo(g, "c1", { agora: AGORA }), []);
  const dois = vincularAoGrupo(g, { unidadeId: "u2", clienteId: "c3", novoNome: "G", agora: AGORA }); // mesmo nome, outra unidade → grupo à parte
  assert.equal(dois.length, 2);
  assert.equal(gruposDaUnidade(dois, "u2").length, 1);
  // grupoId de outra unidade não vale
  assert.throws(() => vincularAoGrupo(g, { unidadeId: "u2", clienteId: "c3", grupoId: g[0].id, agora: AGORA }), /Escolha um grupo/);
});

test("irmãos do grupo: as outras empresas, por nome, sem a própria", () => {
  let g = vincularAoGrupo([], { unidadeId: "u1", clienteId: "c2", novoNome: "G", agora: AGORA });
  g = vincularAoGrupo(g, { unidadeId: "u1", clienteId: "c1", grupoId: g[0].id, agora: AGORA });
  assert.deepEqual(irmaosDoGrupo(g[0], C, "c1").map((c) => c.id), ["c2"]);
  assert.deepEqual(irmaosDoGrupo(g[0], C, "c4").map((c) => c.id), ["c1", "c2"]);
  assert.deepEqual(irmaosDoGrupo(null, C, "c1"), []);
});
