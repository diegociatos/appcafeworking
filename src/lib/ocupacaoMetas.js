// ============================================================================
// ocupacaoMetas.js — ocupação por tipo de espaço e metas comerciais por mês.
// Puro e sem React (tests/ocupacaoMetas.test.js).
//
// Ocupação mede DUAS coisas diferentes e não as mistura:
//  - Locação: salas fixas (contratadas) em relação ao total de espaços do tipo;
//  - Uso por reserva: horas reservadas no mês em relação à capacidade de
//    referência (horas úteis × dias úteis × espaços reserváveis do tipo).
// ============================================================================
import { movimentoDoPeriodo } from "./indicadores.js";

export const HORAS_UTEIS_DIA = 10; // referência: 9h às 19h
const arred1 = (n) => Math.round(n * 10) / 10;

/** Dias úteis (seg–sex) do mês (mes 0..11). Feriados não entram: é uma referência, não uma agenda. */
export function diasUteisDoMes(ano, mes) {
  const total = new Date(ano, mes + 1, 0).getDate();
  let n = 0;
  for (let d = 1; d <= total; d++) { const w = new Date(ano, mes, d).getDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

/**
 * Ocupação por tipo de espaço no mês.
 * reservas: já filtradas pelo mês e sem canceladas — { sala (id), dur (horas) }.
 * Devolve linhas { tipo, espacos, locados, livres, reservaveis, horasReservadas, horasCapacidade, usoPct, locacaoPct }.
 */
export function ocupacaoPorTipo(salas = [], reservasDoMes = [], { ano, mes, horasPorDia = HORAS_UTEIS_DIA } = {}) {
  const porId = new Map(salas.map((s) => [s.id, s]));
  const horasPorSala = new Map();
  for (const r of reservasDoMes) {
    if (!porId.has(r.sala)) continue;
    horasPorSala.set(r.sala, (horasPorSala.get(r.sala) || 0) + (Number(r.dur) || 0));
  }
  const uteis = diasUteisDoMes(ano, mes);
  const tipos = new Map();
  for (const s of salas) {
    if (s.active === false) continue;
    const t = s.tipo || "Outros";
    const l = tipos.get(t) || { tipo: t, espacos: 0, locados: 0, reservaveis: 0, horasReservadas: 0 };
    l.espacos++;
    if (s.contratada) l.locados++;
    else { l.reservaveis++; l.horasReservadas += horasPorSala.get(s.id) || 0; }
    tipos.set(t, l);
  }
  return [...tipos.values()].map((l) => {
    const horasCapacidade = l.reservaveis * uteis * horasPorDia;
    return {
      ...l, livres: l.espacos - l.locados, horasReservadas: arred1(l.horasReservadas), horasCapacidade,
      locacaoPct: l.espacos ? Math.round((l.locados / l.espacos) * 100) : 0,
      usoPct: horasCapacidade ? Math.min(100, Math.round((l.horasReservadas / horasCapacidade) * 100)) : null,
    };
  }).sort((a, b) => b.espacos - a.espacos || a.tipo.localeCompare(b.tipo));
}

/** Meta de um ano: { ano, receita: number[12], clientesNovos: number[12] }. Normaliza o que veio salvo. */
export function normalizarMeta(doc, ano) {
  const doze = (v) => Array.from({ length: 12 }, (_, i) => { const n = Number(v?.[i]); return Number.isFinite(n) && n > 0 ? n : 0; });
  return { ano, receita: doze(doc?.receita), clientesNovos: doze(doc?.clientesNovos) };
}

/** Mês "AAAA-MM-DD…" (campo desde do cliente) → { ano, mes } ou null. */
function mesDeEntrada(c) {
  const m = String(c?.desde || "").match(/^(\d{4})-(\d{2})/);
  return m ? { ano: +m[1], mes: +m[2] - 1 } : null;
}

/**
 * Metas × realizado por mês. Receita realizada = entradas pagas por competência
 * (mesma fonte única do Painel). Clientes novos = clientes cuja entrada ("desde") cai no mês.
 * Linhas: { mes, metaReceita, receita, receitaPct|null, metaClientes, clientesNovos, clientesPct|null }.
 */
export function metasVsRealizado(meta, { lancamentos = [], clientes = [] } = {}) {
  const m = normalizarMeta(meta, meta?.ano);
  const linhas = m.receita.map((metaReceita, mes) => {
    const receita = movimentoDoPeriodo(lancamentos, { ano: m.ano, mes, regime: "competencia" }).entradas;
    const clientesNovos = clientes.filter((c) => { const e = mesDeEntrada(c); return e && e.ano === m.ano && e.mes === mes; }).length;
    const metaClientes = m.clientesNovos[mes];
    return {
      mes, metaReceita, receita, receitaPct: metaReceita ? Math.round((receita / metaReceita) * 100) : null,
      metaClientes, clientesNovos, clientesPct: metaClientes ? Math.round((clientesNovos / metaClientes) * 100) : null,
    };
  });
  const soma = (k) => linhas.reduce((s, l) => s + l[k], 0);
  const metaReceita = soma("metaReceita"), receita = soma("receita");
  return {
    linhas,
    total: { metaReceita, receita, receitaPct: metaReceita ? Math.round((receita / metaReceita) * 100) : null, metaClientes: soma("metaClientes"), clientesNovos: soma("clientesNovos") },
  };
}

/** Distribui um total anual igualmente pelos 12 meses (centavos fechando no último). */
export function distribuirAnual(total) {
  const t = Math.round((Number(total) || 0) * 100);
  const base = Math.floor(t / 12);
  return Array.from({ length: 12 }, (_, i) => (i === 11 ? t - base * 11 : base) / 100);
}
