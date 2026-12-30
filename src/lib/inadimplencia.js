// ============================================================================
// Inadimplência unificada e Central de Cobranças — regras puras.
//
// Os recebíveis do CafeWorking moram em DOIS lugares:
//   • lançamentos (app_state): contas a receber lançadas à mão ou geradas por
//     contrato; é a base da aba Inadimplência (src/lib/financeiro.js);
//   • cobranças do Asaas (tabela `cobrancas`): assinaturas e cobranças geradas
//     pela tela Cobranças ou pelo site. Quando a cobrança nasce de um lançamento
//     ela carrega `lancamentoId`/o lançamento carrega `cobrancaId`; as demais
//     (ex.: assinatura) nunca viraram lançamento e ficavam FORA da inadimplência.
// Aqui as cobranças do Asaas vencidas e sem lançamento entram na conta, sem
// contar duas vezes o que já está nos lançamentos.
// ============================================================================

import { hojeBRT, situacaoCobranca } from "./recebimentosOnline.js";

const arred2 = (n) => Math.round(n * 100) / 100;
const DIA_MS = 86_400_000;
const isoDia = (s) => String(s || "").slice(0, 10);

/** Diferença em dias corridos entre duas datas aaaa-mm-dd (b − a). */
export function diasEntreISO(a, b) {
  const pa = Date.parse(`${isoDia(a)}T12:00:00Z`), pb = Date.parse(`${isoDia(b)}T12:00:00Z`);
  if (Number.isNaN(pa) || Number.isNaN(pb)) return 0;
  return Math.round((pb - pa) / DIA_MS);
}

/** Soma `dias` a uma data aaaa-mm-dd. */
export function somarDiasISO(iso, dias) {
  return new Date(Date.parse(`${isoDia(iso)}T12:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

// ---- Percentual de inadimplência com semáforo (mesma régua do ContaOne) -----

export const LIMITES_SEMAFORO = { amarelo: 5, vermelho: 15 };

/** verde < 5%, amarelo de 5% a 15%, vermelho acima de 15%; null sem base. */
export function semaforoInadimplencia(pct) {
  if (pct == null || Number.isNaN(pct)) return null;
  if (pct > LIMITES_SEMAFORO.vermelho) return "vermelho";
  if (pct >= LIMITES_SEMAFORO.amarelo) return "amarelo";
  return "verde";
}

/** vencido ÷ (vencido + a vencer), em %, uma casa. null quando não há nada a receber. */
export function percentualInadimplencia(vencido, aVencer) {
  const base = (Number(vencido) || 0) + (Number(aVencer) || 0);
  if (!(base > 0)) return null;
  return Math.round(((Number(vencido) || 0) / base) * 1000) / 10;
}

// ---- Cobranças do Asaas que faltam na inadimplência -------------------------

/** Ids de cobrança já representados por algum lançamento de entrada (qualquer status). */
export function cobrancasComLancamento(lancamentos = []) {
  return new Set(lancamentos.filter((l) => l?.cobrancaId && l.tipo === "entrada").map((l) => String(l.cobrancaId)));
}

/**
 * Cobrança do Asaas que conta como recebível: em aberto, sem lançamento e que
 * não é reserva (o horário segurado de uma reserva expira sozinho; não é dívida).
 */
function recebivelAsaas(c, representadas, hoje) {
  if (representadas.has(String(c.id))) return null;
  if (c.reservaId) return null;
  if (c.teste) return null; // cobrança de teste não é dívida
  const sit = situacaoCobranca(c, hoje);
  if (sit !== "vencido" && sit !== "aberto") return null;
  return sit;
}

/** Cobranças do Asaas vencidas e sem lançamento: [{ c, dias }], maior atraso primeiro. */
export function cobrancasEmAtraso(cobrancas = [], lancamentos = [], hoje = hojeBRT()) {
  const rep = cobrancasComLancamento(lancamentos);
  return cobrancas
    .filter((c) => recebivelAsaas(c, rep, hoje) === "vencido")
    .map((c) => ({ c, dias: Math.max(1, diasEntreISO(c.vencimento, hoje)) }))
    .sort((a, b) => b.dias - a.dias);
}

/** Cobranças do Asaas a vencer de hoje até hoje+dias (inclusive), sem lançamento. */
export function cobrancasAVencer(cobrancas = [], lancamentos = [], hoje = hojeBRT(), dias = 30) {
  const rep = cobrancasComLancamento(lancamentos);
  const limite = somarDiasISO(hoje, dias);
  return cobrancas
    .filter((c) => recebivelAsaas(c, rep, hoje) === "aberto" && isoDia(c.vencimento) >= hoje && isoDia(c.vencimento) <= limite)
    .map((c) => ({ c, dias: diasEntreISO(hoje, c.vencimento) }))
    .sort((a, b) => a.dias - b.dias);
}

/**
 * Carteira de recebíveis: soma lançamentos e cobranças do Asaas.
 *   lanc: { vencido, aVencer } já calculados pelo núcleo financeiro (resumoRecebiveis / vencimentosAte)
 */
export function carteiraDeRecebiveis({ lanc = { vencido: 0, aVencer: 0 }, cobrancas = [], lancamentos = [], hoje = hojeBRT(), diasAVencer = 30 } = {}) {
  const atraso = cobrancasEmAtraso(cobrancas, lancamentos, hoje);
  const proximas = cobrancasAVencer(cobrancas, lancamentos, hoje, diasAVencer);
  const vencidoAsaas = arred2(atraso.reduce((s, x) => s + x.c.valor, 0));
  const aVencerAsaas = arred2(proximas.reduce((s, x) => s + x.c.valor, 0));
  const vencido = arred2((Number(lanc.vencido) || 0) + vencidoAsaas);
  const aVencer = arred2((Number(lanc.aVencer) || 0) + aVencerAsaas);
  const pct = percentualInadimplencia(vencido, aVencer);
  return {
    vencido, aVencer, pct, semaforo: semaforoInadimplencia(pct),
    asaas: { vencido: vencidoAsaas, qtdVencidas: atraso.length, aVencer: aVencerAsaas, qtdAVencer: proximas.length },
  };
}

// ---- Central de Cobranças ----------------------------------------------------

export const GRUPOS_CENTRAL = [
  { id: "hoje", rotulo: "Vencem hoje" },
  { id: "ontem", rotulo: "Venceram ontem" },
  { id: "atrasados", rotulo: "Atrasados" },
  { id: "proximos", rotulo: "Próximos 7 dias" },
];

/** Grupo da Central para um título com vencimento aaaa-mm-dd; null = fora da Central. */
export function grupoDaCentral(vencimento, hoje = hojeBRT()) {
  const d = diasEntreISO(hoje, vencimento); // negativo = atrasado
  if (d === 0) return "hoje";
  if (d === -1) return "ontem";
  if (d < -1) return "atrasados";
  if (d > 0 && d <= 7) return "proximos";
  return null;
}

/** Dd/mm/aaaa → aaaa-mm-dd (lançamentos guardam a data em formato brasileiro). */
export function isoDeBR(br) {
  const m = String(br || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** aaaa-mm-dd → dd/mm/aaaa. */
export function brDeISO(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/**
 * Item da Central a partir de um título. `contatos` = histórico de cobranças já feitas
 * ({ data (dd/mm/aaaa), canal, obs, promessaAte? }).
 * `promessaAte` do contato mais recente que tenha promessa; "promessa vigente" = ainda não passou.
 */
export function itemDaCentral({ chave, origem, cliente, descricao, valor, vencimento, contatos = [], extra = {} }, hoje = hojeBRT()) {
  const grupo = grupoDaCentral(vencimento, hoje);
  if (!grupo) return null;
  const comPromessa = [...contatos].reverse().find((x) => x.promessaAte);
  const promessaAte = comPromessa?.promessaAte || null;
  const ultimo = contatos[contatos.length - 1] || null;
  return {
    chave, origem, cliente, descricao, valor: Number(valor) || 0, vencimento: isoDia(vencimento), grupo,
    dias: diasEntreISO(vencimento, hoje), // >0 atraso, <0 a vencer
    contatos, ultimoContato: ultimo, promessaAte,
    promessaVigente: !!promessaAte && promessaAte >= hoje,
    promessaQuebrada: !!promessaAte && promessaAte < hoje,
    cobradoHoje: contatos.some((x) => isoDeBR(x.data) === hoje || x.data === hoje),
    ...extra,
  };
}

/** Ordena a fila: promessa quebrada primeiro, depois maior atraso, depois maior valor. */
export function ordenarCentral(itens = []) {
  const peso = (x) => (x.promessaQuebrada ? 0 : 1);
  return [...itens].sort((a, b) => peso(a) - peso(b) || b.dias - a.dias || b.valor - a.valor);
}

/** Agrupa e totaliza: { hoje: { itens, total }, ... }. Quem tem promessa vigente vai para "emPromessa" e sai dos grupos. */
export function montarCentral(itens = []) {
  const r = { emPromessa: { itens: [], total: 0 } };
  for (const g of GRUPOS_CENTRAL) r[g.id] = { itens: [], total: 0 };
  for (const x of ordenarCentral(itens.filter(Boolean))) {
    const alvo = x.promessaVigente ? r.emPromessa : r[x.grupo];
    alvo.itens.push(x);
    alvo.total = arred2(alvo.total + x.valor);
  }
  return r;
}
