// Lista de cobranças (Cartão e PIX): filtro por texto, período de vencimento e situação, e ordens (puro, testado).
import { ordenar } from "./tabela.js";
import { pontuar } from "./buscaGlobal.js";

// [rótulo, coluna, direção]. A lista já chega da mais recente para a mais antiga; "recentes" mantém essa ordem.
export const ORDENS_COBRANCAS = {
  recentes: ["Mais recentes", null, "asc"],
  venc_asc: ["Vencimento (mais antigo)", "vencimento", "asc"],
  venc_desc: ["Vencimento (mais novo)", "vencimento", "desc"],
  valor_desc: ["Maior valor", "valor", "desc"],
  cliente_asc: ["Cliente (A–Z)", "cliente", "asc"],
};

const COLUNAS = {
  vencimento: { valor: (c) => String(c.vencimento || "").slice(0, 10), tipo: "data" },
  valor: { valor: (c) => Number(c.valor), tipo: "numero" },
  cliente: { valor: (c) => c.cliente },
};

/** Filtros: busca (nome/descrição sem acento; CPF/CNPJ com ou sem pontuação), venDe/venAte (AAAA-MM-DD), status ("todos" ou id). */
export function listarCobrancas(cobrancas, { busca = "", venDe = "", venAte = "", status = "todos", ordem = "recentes" } = {}) {
  const termo = String(busca || "").trim();
  const filtradas = (cobrancas || []).filter((c) => {
    if (status !== "todos" && c.status !== status) return false;
    if (termo && pontuar(termo, [c.cliente, c.descricao], [c.documento]) === 0) return false;
    const v = String(c.vencimento || "").slice(0, 10);
    if (venDe && v < venDe) return false;
    if (venAte && v > venAte) return false;
    return true;
  });
  const [, coluna, direcao] = ORDENS_COBRANCAS[ordem] || ORDENS_COBRANCAS.recentes;
  return coluna ? ordenar(filtradas, coluna, direcao, COLUNAS) : filtradas;
}
