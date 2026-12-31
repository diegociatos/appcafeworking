import test from "node:test";
import assert from "node:assert/strict";
import { confirmar, avisar, registrarHost, duracaoDoAviso } from "../src/lib/dialogos.js";

test("sem host e sem navegador: confirmar recusa (não faz a ação) e avisar não quebra", async () => {
  assert.equal(await confirmar("Apagar?"), false);
  assert.doesNotThrow(() => avisar.erro("falhou"));
});

test("com host: confirmar entrega a mensagem e as opções, e resolve com a resposta", async () => {
  const recebidos = [];
  const sair = registrarHost((p) => { recebidos.push(p); if (p.tipo === "confirmar") p.resolver(true); });
  const r = await confirmar("Excluir?", { titulo: "Excluir título", perigo: true });
  assert.equal(r, true);
  assert.equal(recebidos[0].tipo, "confirmar");
  assert.equal(recebidos[0].mensagem, "Excluir?");
  assert.equal(recebidos[0].titulo, "Excluir título");
  assert.equal(recebidos[0].perigo, true);
  sair();
});

test("com host: avisar.erro/sucesso/info e avisar() simples chegam com o nível certo", () => {
  const recebidos = [];
  const sair = registrarHost((p) => recebidos.push(p));
  avisar.erro("a"); avisar.sucesso("b"); avisar.info("c"); avisar("d");
  assert.deepEqual(recebidos.map((p) => [p.tipo, p.nivel, p.mensagem]), [["aviso", "erro", "a"], ["aviso", "sucesso", "b"], ["aviso", "info", "c"], ["aviso", "info", "d"]]);
  sair();
});

test("host antigo não desfaz o registro do novo", async () => {
  const sairA = registrarHost((p) => p.resolver?.(false));
  const sairB = registrarHost((p) => p.resolver?.(true));
  sairA(); // já foi substituído: não pode remover o B
  assert.equal(await confirmar("x"), true);
  sairB();
  assert.equal(await confirmar("x"), false);
});

test("erro fica mais tempo na tela que sucesso", () => {
  assert.ok(duracaoDoAviso("erro") > duracaoDoAviso("info"));
  assert.ok(duracaoDoAviso("info") > duracaoDoAviso("sucesso"));
});
