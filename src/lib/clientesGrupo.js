// Cadastro central de clientes (auditoria 30/12, seção 5): impedir cadastro duplicado na hora de criar
// e ligar empresas do mesmo grupo empresarial SEM misturá-las (cada empresa segue sendo um cliente,
// com o próprio CPF/CNPJ, contratos e cobranças). Puro; tests/clientesGrupo.test.js.
//
// Grupos ficam na entidade "gruposEmpresariais" do app_state (um documento por grupo, por unidade):
//   { id, unidadeId, nome, clienteIds: [id...], atualizadoEm, atualizadoPor }
// Um cliente pertence a no máximo um grupo.

import { limparDocumento } from "./documentoBr.js";
import { normNome } from "./clientesDuplicados.js";

const docDe = (c) => limparDocumento(c?.documento ?? c?.cnpj ?? c?.cpf ?? "");

/**
 * Antes de criar/alterar um cliente: já existe alguém igual?
 * - bloqueio: mesmo CPF/CNPJ na MESMA unidade (a tela não deixa salvar);
 * - avisos: mesmo CPF/CNPJ em outra unidade, ou mesmo nome na unidade (a tela pede confirmação).
 * `candidato.id` (edição) é ignorado na comparação.
 */
export function acharDuplicidade(clientes = [], candidato = {}) {
  const doc = docDe(candidato);
  const nome = normNome(candidato.nome);
  const outros = clientes.filter((c) => c.id !== candidato.id);
  const mesmoDoc = doc.length >= 11 ? outros.filter((c) => docDe(c) === doc) : [];
  const bloqueio = mesmoDoc.find((c) => c.unidadeId === candidato.unidadeId) || null;
  const avisos = [
    ...mesmoDoc.filter((c) => c !== bloqueio).map((cliente) => ({ tipo: "documento_outra_unidade", cliente })),
    ...(nome.length >= 3 ? outros.filter((c) => c.unidadeId === candidato.unidadeId && c !== bloqueio && normNome(c.nome) === nome).map((cliente) => ({ tipo: "nome", cliente })) : []),
  ];
  return { bloqueio, avisos };
}

export const grupoDoCliente = (grupos = [], clienteId) => grupos.find((g) => (g.clienteIds || []).includes(clienteId)) || null;
export const gruposDaUnidade = (grupos = [], unidadeId) => grupos.filter((g) => g.unidadeId === unidadeId);

/**
 * Coloca o cliente em um grupo existente (grupoId) ou cria um novo (novoNome; se já houver grupo com
 * esse nome na unidade, entra nele). Tira o cliente de qualquer outro grupo e apaga grupos que ficam vazios.
 */
export function vincularAoGrupo(grupos = [], { unidadeId, clienteId, grupoId, novoNome, agora, autor }) {
  const nome = String(novoNome ?? "").replace(/\s+/g, " ").trim();
  const existente = grupoId
    ? grupos.find((g) => g.id === grupoId && g.unidadeId === unidadeId)
    : nome ? grupos.find((g) => g.unidadeId === unidadeId && normNome(g.nome) === normNome(nome)) : null;
  if (!existente && !nome) throw new Error("Escolha um grupo ou informe o nome do novo grupo.");
  const alvoId = existente?.id || `grp_${unidadeId}_${String(agora).replace(/\D/g, "")}`;
  const semOCliente = grupos
    .map((g) => ({ ...g, clienteIds: (g.clienteIds || []).filter((id) => id !== clienteId) }))
    .filter((g) => g.clienteIds.length > 0 || g.id === alvoId);
  const marca = { atualizadoEm: String(agora), atualizadoPor: autor || "equipe" };
  if (existente) return semOCliente.map((g) => (g.id === alvoId ? { ...g, clienteIds: [...g.clienteIds, clienteId], ...marca } : g));
  return [...semOCliente, { id: alvoId, unidadeId, nome, clienteIds: [clienteId], ...marca }];
}

/** Tira o cliente do grupo; grupo que fica vazio some. */
export function desvincularDoGrupo(grupos = [], clienteId, { agora, autor } = {}) {
  return grupos
    .map((g) => ((g.clienteIds || []).includes(clienteId) ? { ...g, clienteIds: g.clienteIds.filter((id) => id !== clienteId), atualizadoEm: String(agora ?? g.atualizadoEm), atualizadoPor: autor || g.atualizadoPor } : g))
    .filter((g) => g.clienteIds.length > 0);
}

/** Empresas do grupo (exceto a própria), na ordem do nome. */
export function irmaosDoGrupo(grupo, clientes = [], clienteId) {
  if (!grupo) return [];
  return clientes
    .filter((c) => c.id !== clienteId && (grupo.clienteIds || []).includes(c.id))
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}
