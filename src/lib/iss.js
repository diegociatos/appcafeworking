// ============================================================================
// iss.js — ISS destacado na nota × ISS recolhido (pago ao município).
//
// São coisas diferentes e a tela as chamava pelo mesmo nome ("ISS recolhido"):
//  - DESTACADO: o ISS que consta nas NFS-e autorizadas (campo `iss` da nota);
//    é imposto devido sobre o que foi faturado, não necessariamente pago.
//  - RECOLHIDO: o que saiu do caixa para o município, ou seja, lançamento de
//    SAÍDA paga, subcategoria "ISS" (categoria Tributos), no mês do pagamento.
// No Simples Nacional o ISS vai dentro do DAS: não há guia de ISS separada e o
// "recolhido" aparece zerado — isso é esperado, não erro.
// Puro e sem React (tests/iss.test.js).
// ============================================================================
import { ehOperacional } from "./indicadores.js";
import { dataCaixa } from "./financeiro.js";

const arred2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Guia de ISS: saída com subcategoria exatamente "ISS" (ou "ISS retido"), não ISS "do cliente". */
export const ehGuiaIss = (l) => l?.tipo === "saida" && /^iss( retido)?$/.test(semAcento(l.subcategoria));

/** ISS destacado nas notas autorizadas emitidas no ano (e opcionalmente no mês, 0..11). */
export function issDestacado(notas = [], { ano, mes } = {}) {
  const itens = notas.filter((n) => {
    if (n.status !== "autorizada") return false;
    const m = String(n.emitidaEm || "").match(/^(\d{4})-(\d{2})/);
    if (!m) return false;
    return +m[1] === ano && (mes == null || +m[2] - 1 === mes);
  });
  return { total: arred2(itens.reduce((s, n) => s + (Number(n.iss) || 0), 0)), notas: itens.length, itens };
}

/** ISS recolhido: guias de ISS pagas no ano (e opcionalmente no mês), pela data do pagamento. */
export function issRecolhido(lancamentos = [], { ano, mes } = {}) {
  const itens = lancamentos.filter((l) => {
    if (!ehGuiaIss(l) || l.status !== "pago" || !ehOperacional(l)) return false;
    const c = dataCaixa(l);
    return !!c && c.ano === ano && (mes == null || c.mes === mes);
  });
  return { total: arred2(itens.reduce((s, l) => s + (Number(l.valor) || 0), 0)), guias: itens.length, itens };
}

/** Comparativo: diferença = destacado − recolhido (positivo = ISS devido ainda não pago/ou dentro do DAS). */
export function comparativoIss(notas, lancamentos, periodo) {
  const d = issDestacado(notas, periodo);
  const r = issRecolhido(lancamentos, periodo);
  return { destacado: d.total, recolhido: r.total, diferenca: arred2(d.total - r.total), notas: d.notas, guias: r.guias };
}
