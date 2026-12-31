import test from "node:test";
import assert from "node:assert/strict";
import { nomeImpressoraValido, respostaDeRpc } from "../src/lib/impressoras.js";
import { erroDaResposta } from "../src/lib/erros.js";

test("nome da impressora: 2 a 80 caracteres, sem contar espaços nas pontas", () => {
  assert.equal(nomeImpressoraValido("Recepção"), true);
  assert.equal(nomeImpressoraValido("  A "), false);
  assert.equal(nomeImpressoraValido(""), false);
  assert.equal(nomeImpressoraValido(null), false);
  assert.equal(nomeImpressoraValido("x".repeat(80)), true);
  assert.equal(nomeImpressoraValido("x".repeat(81)), false);
});

test("erro do servidor (RPC) com mensagem nossa chega legível à tela", () => {
  const dados = { code: "23505", message: "Já existe uma impressora ativa com esse nome nesta unidade." };
  assert.equal(erroDaResposta(409, respostaDeRpc(dados), "teste").message, dados.message);
  const perm = { code: "42501", message: "Sem permissão para cadastrar impressoras nesta unidade." };
  assert.equal(erroDaResposta(403, respostaDeRpc(perm), "teste").message, perm.message);
});

test("erro técnico do banco continua escondido atrás da frase genérica", () => {
  const tecnico = { code: "23503", message: 'insert or update on table "impressoras" violates foreign key constraint' };
  assert.equal(respostaDeRpc(tecnico), tecnico);
  assert.match(erroDaResposta(409, respostaDeRpc(tecnico), "teste").message, /Não foi possível concluir/);
  assert.equal(respostaDeRpc(null), null);
});

test("função ainda não instalada no banco: mensagem clara, não 'não encontrado'", () => {
  const r = respostaDeRpc({ code: "PGRST202", message: "Could not find the function public.impressora_cadastrar" });
  assert.match(erroDaResposta(404, r, "teste").message, /ainda não foi liberado/);
});