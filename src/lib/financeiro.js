// ============================================================================
// financeiro.js — núcleo puro e testável de datas, vencimentos, classificação
// de recebíveis e geração de parcelas. Centraliza as regras que antes estavam
// espalhadas (e divergentes) entre Dashboard, Financeiro e os geradores de
// recorrência. Sem React, sem estado: tudo recebe entrada e devolve saída, para
// permitir testes determinísticos (tests/financeiro.test.js).
//
// Princípios (auditoria financeira 2026-11):
//  - NUNCA inventar data/cliente/competência. Quando a data real não pode ser
//    derivada dos campos existentes, o recebível é marcado "inconsistente" e
//    aparece numa fila de revisão — não some silenciosamente.
//  - O dia de vencimento das recorrências é guardado (hoje no campo `data`, às
//    vezes como dia solto "1"/"20"). Compor a data real a partir de
//    (ano, mês, dia) que JÁ existem é interpretação, não invenção.
//  - Datas locais no fuso America/Sao_Paulo. Não vence no próprio dia.
// ============================================================================
import { anoDoLancamento } from "./dateUtils.js";

export const CATEGORIAS_NAO_COMERCIAIS = ["Investimentos/Dividendos", "Conta Movimentação"];

/** Categoria que NÃO é recebimento comercial (transferência, aporte, aplicação,
 *  resgate, dividendo). Fica fora da fila "vincular a cliente" e da receita. */
export function ehNaoComercial(l) {
  return CATEGORIAS_NAO_COMERCIAIS.includes(String(l?.categoria || ""));
}

/** Reserva ainda NÃO paga (booking tentativo). A reserva avulsa só vira receita
 *  quando é paga — e aí, na MESMA linha (id determinístico lc_res_<id>), o status
 *  vira "pago" com a data do pagamento. Enquanto previsto, é uma reserva
 *  aguardando pagamento, acompanhada na agenda de Reservas, e NÃO deve envelhecer
 *  como recebível vencido na inadimplência nem inflar "a receber". */
export function ehReservaPendente(l) {
  return l?.origem === "reserva" && l?.status === "previsto";
}

/** Registro de TESTE (QA) marcado como tal: nao entra em indicador, inadimplencia nem cobranca.
 *  A marca nao apaga nem esconde o registro; so o isola da producao. */
export const ehTeste = (x) => x?.teste === true;

/** Chave inteira ordenável de uma data só-dia (ano*10000 + mes1a12*100 + dia). */
export function chaveDia(ano, mes0, dia) {
  return ano * 10000 + (mes0 + 1) * 100 + dia;
}

/** Hoje no fuso America/Sao_Paulo como { ano, mes (0..11), dia, chave }. */
export function hojeSP(agora = new Date()) {
  // en-CA => YYYY-MM-DD, estável para fatiar.
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(agora);
  const [a, m, d] = iso.split("-").map(Number);
  return { ano: a, mes: m - 1, dia: d, chave: chaveDia(a, m - 1, d) };
}

/** É uma data completa e real no formato DD/MM/AAAA? */
export function dataValidaCompleta(s) {
  const m = String(s || "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return false;
  const dia = +m[1], mes = +m[2] - 1, ano = +m[3];
  if (mes < 0 || mes > 11 || dia < 1 || dia > 31) return false;
  const dt = new Date(ano, mes, dia);
  return dt.getFullYear() === ano && dt.getMonth() === mes && dt.getDate() === dia;
}

/** Extrai só o dia do campo `data` quando ele é um dia solto ("1", "20") ou
 *  um "dd/mm[/aaaa]". Devolve o número do dia ou null. */
function diaDoCampoData(s) {
  const t = String(s || "").trim();
  if (/^\d{1,2}$/.test(t)) { const d = +t; return d >= 1 && d <= 31 ? d : null; }
  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?$/);
  if (m) { const d = +m[1]; return d >= 1 && d <= 31 ? d : null; }
  return null;
}

/**
 * Data de vencimento REAL do lançamento, derivada sem inventar nada:
 *   1) `dataVencimento` se for DD/MM/AAAA completa;
 *   2) `data` se for DD/MM/AAAA completa;
 *   3) dia (de `dataVencimento` ou `data`, mesmo que solto "1") + competência
 *      (mes + ano do próprio lançamento) → compõe a data.
 * Devolve { ano, mes, dia, chave } ou null quando não há dia reconhecível
 * (ex.: data "—" ou vazia) — nesse caso o recebível é inconsistente.
 */
export function vencimentoReal(l) {
  for (const campo of [l?.dataVencimento, l?.data]) {
    if (dataValidaCompleta(campo)) {
      const [dia, mes, ano] = String(campo).split("/").map(Number);
      return { ano, mes: mes - 1, dia, chave: chaveDia(ano, mes - 1, dia), composto: false };
    }
  }
  const dia = diaDoCampoData(l?.dataVencimento) ?? diaDoCampoData(l?.data);
  if (dia == null) return null;
  const mes0 = Number.isInteger(+l?.mes) ? Math.max(0, Math.min(11, +l.mes)) : null;
  if (mes0 == null) return null;
  const ano = anoDoLancamento(l);
  // Limita o dia ao último dia do mês (ex.: dia 31 em mês de 30).
  const ultimo = new Date(ano, mes0 + 1, 0).getDate();
  const diaOk = Math.min(dia, ultimo);
  return { ano, mes: mes0, dia: diaOk, chave: chaveDia(ano, mes0, diaOk), composto: true };
}

/**
 * Data do EVENTO DE CAIXA (regime de caixa): o dia em que o dinheiro de fato
 * entrou ou saiu. Regra pedida pela operação: uma conta vencida, ao ser marcada
 * paga, cai no caixa (e no DRE por caixa) no mês do PAGAMENTO — não no mês de
 * competência. Ordem de derivação, sem inventar nada:
 *   1) `dataPagamento` se for DD/MM/AAAA completa  → dia do pagamento;
 *   2) `data` se for DD/MM/AAAA completa            → data real do lançamento;
 *   3) dia solto (de `data`/`dataVencimento`) + competência (mes+ano)  → compõe.
 * Devolve { ano, mes, dia, chave, date, origem } ou null quando nada é
 * derivável. `origem`: "pagamento" quando veio da dataPagamento, senão
 * "competencia". Os chamadores já restringem a lançamentos pagos; a função não
 * olha o status, só as datas.
 */
export function dataCaixa(l) {
  for (const [campo, origem] of [[l?.dataPagamento, "pagamento"], [l?.data, "competencia"]]) {
    if (dataValidaCompleta(campo)) {
      const [dia, mes, ano] = String(campo).split("/").map(Number);
      return { ano, mes: mes - 1, dia, chave: chaveDia(ano, mes - 1, dia), date: new Date(ano, mes - 1, dia), origem };
    }
  }
  const dia = diaDoCampoData(l?.data) ?? diaDoCampoData(l?.dataVencimento);
  const mes0 = Number.isInteger(+l?.mes) ? Math.max(0, Math.min(11, +l.mes)) : null;
  if (dia == null || mes0 == null) return null;
  const ano = anoDoLancamento(l);
  const ultimo = new Date(ano, mes0 + 1, 0).getDate();
  const diaOk = Math.min(dia, ultimo);
  return { ano, mes: mes0, dia: diaOk, chave: chaveDia(ano, mes0, diaOk), date: new Date(ano, mes0, diaOk), origem: "competencia" };
}

/**
 * Classifica um recebível (lançamento tipo entrada) na data de referência.
 * Só faz sentido para status "previsto" (obrigação em aberto).
 *   - "inconsistente": sem vencimento derivável → fila de revisão.
 *   - "vencido": vencimento < hoje (não vence no próprio dia).
 *   - "futuro": vencimento em ano posterior ao de hoje (projeção contratual).
 *   - "a_vencer": vence hoje ou adiante, dentro do ano corrente.
 * Devolve { classe, venc, diasAtraso }.
 */
export function classificarRecebivel(l, hoje = hojeSP()) {
  const venc = vencimentoReal(l);
  if (!venc) return { classe: "inconsistente", venc: null, diasAtraso: 0 };
  if (venc.ano > hoje.ano) return { classe: "futuro", venc, diasAtraso: 0 };
  if (venc.chave < hoje.chave) {
    const a = new Date(venc.ano, venc.mes, venc.dia);
    const b = new Date(hoje.ano, hoje.mes, hoje.dia);
    const dias = Math.round((b - a) / 86400000);
    return { classe: "vencido", venc, diasAtraso: dias };
  }
  return { classe: "a_vencer", venc, diasAtraso: 0 };
}

/** Saldo residual da obrigação (base para inadimplência). Sem modelo de
 *  pagamento parcial ainda: previsto → valor, pago → 0. Estruturado para
 *  evoluir (descontos/juros/parciais) sem mudar os chamadores. */
export function saldoResidual(l) {
  if (l?.status === "pago") return 0;
  const bruto = Number(l?.valor) || 0;
  const abatido = Number(l?.valorRecebido) || 0; // reservado para parciais futuros
  return Math.max(0, bruto - abatido);
}

/**
 * Monta uma parcela de recorrência/contrato com datas CONSISTENTES:
 * competência (mes 0..11 + ano) e `data`/`dataVencimento` completas DD/MM/AAAA
 * derivadas do dia de vencimento. Corrige a raiz do bug "data=1".
 *   base: campos comuns (descricao, valor, categoria, subcategoria, clienteId…)
 *   compMes0, compAno: competência-base (mês 0..11 e ano) da 1ª parcela
 *   offset: deslocamento em meses (0,1,2…)
 *   diaVencimento: dia do mês (1..31); ajustado ao último dia do mês
 */
export function montarParcela(base, compMes0, compAno, offset, diaVencimento) {
  const total = (compAno * 12 + compMes0) + offset;
  const ano = Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const diaBruto = Math.max(1, Math.min(31, parseInt(diaVencimento, 10) || 1));
  const ultimo = new Date(ano, mes + 1, 0).getDate();
  const dia = Math.min(diaBruto, ultimo);
  const dd = String(dia).padStart(2, "0");
  const mm = String(mes + 1).padStart(2, "0");
  const dataBR = `${dd}/${mm}/${ano}`;
  return {
    ...base,
    mes, ano,
    data: dataBR,
    dataVencimento: dataBR,
    status: "previsto",
  };
}

/** Meses (0..11) SEM provisão dentro do intervalo coberto por uma recorrência.
 *  Recebe os meses já provisionados; devolve só os buracos entre o primeiro e o
 *  último (fora do intervalo não é buraco — a recorrência ainda não começou ou
 *  já terminou). Ex.: [0,1,3] → [2]. */
export function mesesSemProvisao(mesesPresentes = []) {
  const ms = [...new Set(mesesPresentes.map(Number))].filter((m) => m >= 0 && m <= 11).sort((a, b) => a - b);
  if (ms.length < 2) return [];
  const set = new Set(ms);
  const faltas = [];
  for (let m = ms[0]; m <= ms[ms.length - 1]; m++) if (!set.has(m)) faltas.push(m);
  return faltas;
}

/** Projeção de caixa: previstos (a receber e a pagar) que vencem de HOJE até
 *  hoje+dias (inclusive). Usa o vencimento real; ignora inconsistentes e reservas
 *  pendentes. Vencidos (já passados) não entram — ficam no aging da inadimplência.
 *  Devolve { receber, pagar, saldo, itens:[{l,venc,tipo}] }. */
export function vencimentosAte(lancamentos = [], hoje = hojeSP(), dias = 7) {
  const d = new Date(hoje.ano, hoje.mes, hoje.dia + dias);
  const limite = chaveDia(d.getFullYear(), d.getMonth(), d.getDate());
  const r = { receber: 0, pagar: 0, saldo: 0, itens: [] };
  for (const l of lancamentos) {
    if (l?.status !== "previsto" || ehReservaPendente(l) || ehTeste(l)) continue;
    const v = vencimentoReal(l);
    if (!v || v.chave < hoje.chave || v.chave > limite) continue;
    const val = saldoResidual(l);
    if (l.tipo === "entrada") r.receber += val;
    else if (l.tipo === "saida") r.pagar += val;
    r.itens.push({ l, venc: v, tipo: l.tipo });
  }
  r.saldo = Math.round((r.receber - r.pagar) * 100) / 100;
  r.receber = Math.round(r.receber * 100) / 100;
  r.pagar = Math.round(r.pagar * 100) / 100;
  return r;
}

/** Agrega recebíveis previstos por classe, com soma e contagem. Fonte única
 *  para Dashboard, Contas a Receber, Inadimplência e relatórios. */
export function resumoRecebiveis(lancamentos = [], hoje = hojeSP()) {
  const base = { vencido: 0, a_vencer: 0, futuro: 0, inconsistente: 0 };
  const r = {
    vencido: { n: 0, total: 0 }, a_vencer: { n: 0, total: 0 },
    futuro: { n: 0, total: 0 }, inconsistente: { n: 0, total: 0 },
    itens: [],
  };
  void base;
  for (const l of lancamentos) {
    if (l?.tipo !== "entrada" || l?.status !== "previsto") continue;
    if (ehReservaPendente(l)) continue; // reserva não paga não é recebível vencido
    if (ehTeste(l)) continue; // registro de teste não é dívida
    const saldo = saldoResidual(l);
    if (saldo <= 0) continue;
    const c = classificarRecebivel(l, hoje);
    r[c.classe].n += 1;
    r[c.classe].total += saldo;
    r.itens.push({ l, saldo, ...c });
  }
  return r;
}
