// Fluxo de caixa projetado: saldo de hoje + o que está previsto, por vencimento.
import { vencimentoReal, hojeSP, ehReservaPendente } from "./financeiro.js";

const centavos = (v) => Math.round(v * 100) / 100;
const chaveISO = (iso) => Number(String(iso).replace(/-/g, ""));

/**
 * @param {object[]} lancamentos
 * @param {{ de: string, ate: string, idsContas?: Set<string>|null, saldoBase: number, hoje?: object }} opts
 *   de/ate em AAAA-MM-DD; idsContas nulo = todas; saldoBase = saldo de hoje das contas.
 */
export function projetarFluxo(lancamentos = [], { de, ate, idsContas = null, saldoBase = 0, hoje = hojeSP() }) {
  const ini = chaveISO(de), fim = chaveISO(ate);
  const emAtraso = { entradas: 0, saidas: 0, qtd: 0 };
  let semData = 0;
  const futuros = [];
  for (const l of lancamentos) {
    if (l?.status !== "previsto" || ehReservaPendente(l)) continue;
    if (idsContas && !idsContas.has(l.contaId)) continue;
    const v = vencimentoReal(l);
    if (!v) { semData++; continue; }
    const valor = Number(l.valor) || 0;
    if (v.chave < hoje.chave) {
      emAtraso[l.tipo === "entrada" ? "entradas" : "saidas"] += valor;
      emAtraso.qtd++;
    } else if (v.chave <= fim) {
      futuros.push({ l, chave: v.chave, valor: l.tipo === "entrada" ? valor : -valor, vencimento: `${String(v.dia).padStart(2, "0")}/${String(v.mes + 1).padStart(2, "0")}/${v.ano}` });
    }
  }
  futuros.sort((a, b) => a.chave - b.chave || b.valor - a.valor);
  let saldo = saldoBase, saldoAbertura = saldoBase;
  const linhas = [];
  for (const f of futuros) {
    saldo = centavos(saldo + f.valor);
    if (f.chave < ini) saldoAbertura = saldo;
    else linhas.push({ l: f.l, vencimento: f.vencimento, saldo });
  }
  emAtraso.entradas = centavos(emAtraso.entradas);
  emAtraso.saidas = centavos(emAtraso.saidas);
  return { linhas, saldoAbertura, saldoFim: saldo, emAtraso, semData };
}
