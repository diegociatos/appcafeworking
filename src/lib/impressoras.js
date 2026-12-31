// Regras do cadastro de impressoras que a tela confere antes de chamar o servidor
// (o banco confere de novo: 2 a 80 caracteres, sem repetir nome ativo na unidade).

export const nomeImpressoraValido = (nome) => {
  const n = String(nome ?? "").trim();
  return n.length >= 2 && n.length <= 80;
};

/** Frases do servidor para o cadastro (funções impressora_*): só estas passam para a tela. */
export const CODIGOS_IMPRESSORA = ["42501", "22023", "23505", "P0002"];

/** Resposta de erro do PostgREST (RPC) com mensagem nossa → formato { error } que erroDaResposta entende. */
export function respostaDeRpc(data) {
  // Função ainda não instalada no banco (migration pendente): diz isso em vez de "não encontrado".
  if (data && typeof data === "object" && data.code === "PGRST202") return { ...data, error: "O cadastro de impressoras pelo painel ainda não foi liberado no servidor. Fale com o suporte." };
  if (data && typeof data === "object" && !data.error && typeof data.message === "string" && CODIGOS_IMPRESSORA.includes(data.code)) {
    return { ...data, error: data.message };
  }
  return data;
}
