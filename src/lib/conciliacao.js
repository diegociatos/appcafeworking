// ============================================================================
// conciliacao.js — sugestão SEGURA de conciliação (previsto × pagamento já feito).
//
// Antes, o sistema pareava só por "mesmo cliente + mesmo valor": toda parcela
// mensal de um aluguel apontava para o mesmo pagamento (139 sugestões, quase
// todas falsas). Agora cada par precisa de mais de um sinal, e a sugestão diz
// por quê. NADA é conciliado automaticamente: é sempre confirmação humana.
//
// Obrigatório: mesmo cliente, mesmo valor (em centavos), pagamento ainda livre
// e data dentro da janela do vencimento. Pontos:
//   base (cliente + valor) 40 · data na janela +10 · mesma competência +30 ·
//   mesmo contrato +20 · mesmo boleto/cobrança (vínculo direto) +50.
// Abaixo de 60 não é sugerido. "alta" = 80+ e sem concorrente; o resto é "media".
// ============================================================================
import { dataCaixa, vencimentoReal, ehReservaPendente } from "./financeiro.js";
import { anoDoLancamento } from "./dateUtils.js";
import { ehOperacional } from "./indicadores.js";

export const JANELA_DIAS = { antes: 45, depois: 120 }; // pagamento em relação ao vencimento
export const PONTUACAO_MINIMA = 60;

const centavos = (v) => Math.round((Number(v) + Number.EPSILON) * 100);
const DIA = 86_400_000;
const competencia = (l) => anoDoLancamento(l) * 12 + (Number(l?.mes) || 0);

/** Pagamentos já usados por uma conciliação anterior (não podem satisfazer outro título). */
function pagamentosOcupados(lancamentos) {
  return new Set(lancamentos.filter((l) => l?.status === "conciliado" && l.conciliadoCom).map((l) => l.conciliadoCom));
}

/** Pontua um par; null se for descartado. */
function avaliarPar(previsto, pago) {
  const motivos = [];
  const ligadoPorBoleto = !!previsto.boletoId && previsto.boletoId === pago.boletoId;
  const ligadoPorCobranca = !!previsto.cobrancaId && previsto.cobrancaId === pago.cobrancaId;
  const vinculoDireto = ligadoPorBoleto || ligadoPorCobranca;

  const contratosDiferentes = previsto.contratoId && pago.contratoId && previsto.contratoId !== pago.contratoId;
  if (contratosDiferentes && !vinculoDireto) return null;

  const mesmaCompetencia = competencia(previsto) === competencia(pago);
  // Pagamento que já pertence a uma parcela de contrato de OUTRA competência não é deste título.
  if (pago.contratoId && !mesmaCompetencia && !vinculoDireto) return null;

  const venc = vencimentoReal(previsto);
  const caixa = dataCaixa(pago);
  let naJanela = false;
  if (venc && caixa) {
    const dias = Math.round((caixa.date.getTime() - new Date(venc.ano, venc.mes, venc.dia).getTime()) / DIA);
    naJanela = dias >= -JANELA_DIAS.antes && dias <= JANELA_DIAS.depois;
  }
  if (!naJanela && !vinculoDireto) return null;

  let score = 40;
  motivos.push("mesmo cliente e mesmo valor");
  if (naJanela) { score += 10; motivos.push("pago perto do vencimento"); }
  if (mesmaCompetencia) { score += 30; motivos.push("mesma competência"); }
  if (previsto.contratoId && previsto.contratoId === pago.contratoId) { score += 20; motivos.push("mesmo contrato"); }
  if (ligadoPorBoleto) { score += 50; motivos.push("mesmo boleto"); }
  if (ligadoPorCobranca) { score += 50; motivos.push("mesma cobrança"); }
  return score >= PONTUACAO_MINIMA ? { score, motivos } : null;
}

/**
 * Sugestões de conciliação: [{ previsto, pago, score, nivel: "alta"|"media", motivos[], avisos[] }].
 * Alta primeiro, depois maior pontuação.
 */
export function sugerirConciliacoes(lancamentos = []) {
  const ocupados = pagamentosOcupados(lancamentos);
  const pagos = lancamentos.filter((l) => l?.tipo === "entrada" && l.status === "pago" && l.clienteId && ehOperacional(l) && !ocupados.has(l.id));
  const previstos = lancamentos.filter((l) => l?.tipo === "entrada" && l.status === "previsto" && l.clienteId && !ehReservaPendente(l) && l.teste !== true);

  const pagosPorChave = new Map();
  for (const g of pagos) {
    const k = `${g.clienteId}|${centavos(g.valor)}`;
    (pagosPorChave.get(k) || pagosPorChave.set(k, []).get(k)).push(g);
  }

  const pares = [];
  for (const p of previstos) {
    for (const g of pagosPorChave.get(`${p.clienteId}|${centavos(p.valor)}`) || []) {
      const a = avaliarPar(p, g);
      if (a) pares.push({ previsto: p, pago: g, score: a.score, motivos: a.motivos, avisos: [] });
    }
  }

  const porPrevisto = new Map();
  const porPago = new Map();
  for (const x of pares) {
    porPrevisto.set(x.previsto.id, (porPrevisto.get(x.previsto.id) || 0) + 1);
    porPago.set(x.pago.id, (porPago.get(x.pago.id) || 0) + 1);
  }
  for (const x of pares) {
    const nPrev = porPrevisto.get(x.previsto.id);
    const nPago = porPago.get(x.pago.id);
    if (nPrev > 1) x.avisos.push(`há ${nPrev} pagamentos possíveis para este título`);
    if (nPago > 1) x.avisos.push(`este pagamento serve a ${nPago} títulos; concilie só o certo`);
    x.nivel = x.score >= 80 && !x.avisos.length ? "alta" : "media";
  }
  return pares.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "alta" ? -1 : 1) || b.score - a.score);
}
