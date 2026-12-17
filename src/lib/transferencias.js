// Transferência entre contas (banco ↔ banco, banco ↔ caixa): dois lançamentos
// pagos ligados por `transferenciaId`, uma saída na origem e uma entrada no
// destino. Contam no saldo de cada conta e em nenhum total de receita ou despesa.
import { chaveDia, dataValidaCompleta } from "./financeiro.js";

export const CATEGORIA_TRANSFERENCIA = "Conta Movimentação";
export const SUBCATEGORIA_TRANSFERENCIA = "Transferência entre contas";

export const ehTransferencia = (l) => !!l?.transferenciaId;
export const semTransferencias = (lista = []) => lista.filter((l) => !ehTransferencia(l));

/** { id, origemId, destinoId, valor, dataISO "AAAA-MM-DD", descricao } → { ok, erro?, pernas } */
export function montarTransferencia({ id, origemId, destinoId, valor, dataISO, descricao }) {
  if (!origemId || !destinoId) return { ok: false, erro: "Escolha a conta de origem e a de destino." };
  if (origemId === destinoId) return { ok: false, erro: "A origem e o destino precisam ser contas diferentes." };
  const v = Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
  if (!(v > 0)) return { ok: false, erro: "Informe um valor maior que zero." };
  const [ano, mes, dia] = String(dataISO || "").split("-");
  const data = `${dia}/${mes}/${ano}`;
  if (!dataValidaCompleta(data)) return { ok: false, erro: "Informe a data da transferência." };
  const comum = {
    transferenciaId: id, status: "pago", valor: v,
    categoria: CATEGORIA_TRANSFERENCIA, subcategoria: SUBCATEGORIA_TRANSFERENCIA,
    descricao: String(descricao || "").trim() || "Transferência entre contas",
    data, dataPagamento: data, mes: Number(mes) - 1, ano: Number(ano), origem: "transferencia",
  };
  return {
    ok: true,
    pernas: [
      { ...comum, id: `${id}-s`, tipo: "saida", contaId: origemId },
      { ...comum, id: `${id}-e`, tipo: "entrada", contaId: destinoId },
    ],
  };
}

/** Ids que andam juntos com `id` (as duas pontas, ou só ele se não for transferência). */
export function idsDoPar(lista = [], id) {
  const alvo = lista.find((l) => l.id === id);
  if (!ehTransferencia(alvo)) return new Set([id]);
  return new Set(lista.filter((l) => l.transferenciaId === alvo.transferenciaId).map((l) => l.id));
}

/** Uma linha por transferência, da mais recente para a mais antiga. */
export function agruparTransferencias(lista = []) {
  const porId = new Map();
  for (const l of lista) {
    if (!ehTransferencia(l)) continue;
    const t = porId.get(l.transferenciaId) || { id: l.transferenciaId, valor: l.valor, data: l.data, descricao: l.descricao, origemId: null, destinoId: null, lancamentoId: l.id };
    if (l.tipo === "saida") t.origemId = l.contaId; else t.destinoId = l.contaId;
    porId.set(l.transferenciaId, t);
  }
  const chave = (t) => {
    const [d, m, a] = String(t.data || "").split("/").map(Number);
    return a ? chaveDia(a, m - 1, d) : 0;
  };
  return [...porId.values()]
    .map((t) => ({ ...t, completa: !!(t.origemId && t.destinoId) }))
    .sort((a, b) => chave(b) - chave(a));
}
