// Alertas de estoque mínimo por tipo de estoque (auditoria 30/12, seção 15).
// Os itens têm `tipo`: "insumo" (cafeteria), "revenda" (produtos para venda) ou "uso" (uso interno:
// limpeza, administrativo, suprimentos). Cada tela só deve alertar o estoque que é dela: o PDV da
// cafeteria não pode avisar que acabou papel higiênico.

export const TIPOS_DA_CAFETERIA = ["insumo", "revenda"];

export const tipoDoItem = (e) => e?.tipo || "uso";

/** Itens da unidade com quantidade no mínimo ou abaixo; `tipos` (opcional) restringe o tipo de estoque. */
export function estoqueBaixo(itens, unidadeId, tipos) {
  return (itens || []).filter((e) =>
    e.unidadeId === unidadeId
    && Number(e.quantidade) <= Number(e.estoqueMinimo)
    && (!tipos || tipos.includes(tipoDoItem(e))));
}
// Grupos de estoque (seção 15): limpeza e administrativo são "uso interno" separados pela categoria.
export const GRUPOS_ESTOQUE = [
  { id: "insumo", label: "Insumos da Cafeteria" },
  { id: "revenda", label: "Produtos para Revenda" },
  { id: "limpeza", label: "Materiais de Limpeza" },
  { id: "administrativo", label: "Materiais Administrativos" },
  { id: "uso", label: "Uso Interno" },
];
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const CATEGORIAS_ADMIN = ["papelaria", "escritorio", "administrativo"];
export function grupoDoItem(e) {
  const t = tipoDoItem(e);
  if (t === "insumo" || t === "revenda") return t;
  const cat = semAcento(e?.categoria);
  if (cat === "limpeza") return "limpeza";
  if (CATEGORIAS_ADMIN.includes(cat)) return "administrativo";
  return "uso";
}
