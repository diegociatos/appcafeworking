// Lista de contratos recorrentes: busca, situação e ordem (puro, testado).
import { ordenar } from "./tabela.js";
import { pontuar } from "./buscaGlobal.js";

export const SITUACOES_CONTRATO = { todos: "Todas as situações", ativo: "Ativos", renovar: "A renovar", encerrado: "Encerrados" };

// [rótulo, coluna, direção]. "padrao" mantém a ordem de cadastro.
export const ORDENS_CONTRATO = {
  padrao: ["Ordem de cadastro", null, "asc"],
  cliente_asc: ["Cliente (A–Z)", "cliente", "asc"],
  fim_asc: ["Fim do contrato (mais cedo)", "fim", "asc"],
  valor_desc: ["Maior valor", "valor", "desc"],
};

/** "Renovar" = ativo cujo prazo já acabou (`venceuIds`); "ativo" exclui esses. `compFim(c)` = mês do fim (ano*12+mês). */
export function situacaoDoContrato(c, venceuIds) {
  if (c.status === "encerrado") return "encerrado";
  return venceuIds?.has(c.id) ? "renovar" : "ativo";
}

export function listarContratos(contratos, { busca = "", situacao = "todos", ordem = "padrao" } = {}, { venceuIds = new Set(), compFim = () => 0 } = {}) {
  const termo = String(busca || "").trim();
  const filtrados = (contratos || []).filter((c) => {
    if (situacao !== "todos" && situacaoDoContrato(c, venceuIds) !== situacao) return false;
    return !termo || pontuar(termo, [c.cliente, c.plano], [c.documento]) > 0;
  });
  const [, coluna, direcao] = ORDENS_CONTRATO[ordem] || ORDENS_CONTRATO.padrao;
  const colunas = {
    cliente: { valor: (c) => c.cliente },
    fim: { valor: (c) => compFim(c), tipo: "numero" },
    valor: { valor: (c) => Number(c.valorMensal), tipo: "numero" },
  };
  return coluna ? ordenar(filtrados, coluna, direcao, colunas) : filtrados;
}
