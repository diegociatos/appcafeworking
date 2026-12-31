// Lista de clientes: filtro por texto/vínculo e ordens disponíveis (puro, testado).
import { ordenar } from "./tabela.js";
import { pontuar } from "./buscaGlobal.js";

// Ordens da lista: [rótulo, coluna, direção]. "desde" é a data de entrada do cliente.
export const ORDENS_CLIENTES = {
  nome_asc: ["Nome (A–Z)", "nome", "asc"],
  nome_desc: ["Nome (Z–A)", "nome", "desc"],
  desde_desc: ["Mais recentes", "desde", "desc"],
  desde_asc: ["Mais antigos", "desde", "asc"],
};

const COLUNAS = { nome: { valor: (c) => c.nome }, desde: { valor: (c) => c.desde, tipo: "data" } };

/** Filtra (texto sem acento, CNPJ/CPF com ou sem pontuação; vínculo todos|contrato|avulso) e ordena. */
export function listarClientes(clientes, { busca = "", vinculo = "todos", ordem = "nome_asc" } = {}) {
  const termo = String(busca || "").trim();
  const [, coluna, direcao] = ORDENS_CLIENTES[ordem] || ORDENS_CLIENTES.nome_asc;
  const filtrados = (clientes || []).filter((c) => {
    if (vinculo !== "todos" && (vinculo === "avulso") !== (c.vinculo === "avulso")) return false;
    if (!termo) return true;
    return pontuar(termo, [c.nome, c.plano, c.vinculo === "avulso" ? "avulso" : "contrato", c.email], [c.cnpj, c.documento]) > 0;
  });
  return ordenar(filtrados, coluna, direcao, COLUNAS);
}
