// Contas a Pagar e a Receber — regras puras da lista e das parcelas.
import { vencimentoReal, dataValidaCompleta, hojeSP, ehReservaPendente } from "./financeiro.js";
import { anoDoLancamento } from "./dateUtils.js";

const p2 = (n) => String(n).padStart(2, "0");
const br = (ano, mes0, dia) => `${p2(dia)}/${p2(mes0 + 1)}/${ano}`;
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "2026-12-17" (input date) → "17/12/2026". */
export function dataBRdeISO(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/**
 * Títulos em aberto de um tipo, prontos para a tabela.
 * filtros: { tipo, mes?, ano?, base?: "vencimento"|"competencia", situacao?, busca?, nomes? }
 * `nomes` é { [fornecedorId ou clienteId]: nome }, para a busca achar por pessoa.
 */
export function linhasDeContas(lancamentos = [], filtros = {}, hoje = hojeSP()) {
  const { tipo, mes, ano, base = "vencimento", situacao = "todas", nomes = {} } = filtros;
  const termo = semAcento(filtros.busca).trim();
  const out = [];
  for (const l of lancamentos) {
    if (l?.tipo !== tipo || l?.status !== "previsto") continue;
    // Reserva avulsa nao paga e horario segurado, nao titulo: fica na agenda (mesma regra da Inadimplencia).
    if (tipo === "entrada" && ehReservaPendente(l)) continue;
    const v = vencimentoReal(l);
    let sit = "sem_data";
    if (v) sit = v.chave < hoje.chave ? "vencida" : v.chave === hoje.chave ? "hoje" : "a_vencer";
    if (mes != null && ano != null) {
      const ok = base === "competencia"
        ? Number(l.mes) === mes && anoDoLancamento(l) === ano
        : !!v && v.mes === mes && v.ano === ano;
      if (!ok) continue;
    }
    if (situacao !== "todas" && situacao !== sit) continue;
    const pessoa = nomes[tipo === "saida" ? l.fornecedorId : l.clienteId] || l.clienteNome || "";
    if (termo && !semAcento(`${l.descricao || ""} ${l.categoria || ""} ${l.subcategoria || ""} ${pessoa} ${l.valor}`).includes(termo)) continue;
    out.push({ l, situacao: sit, pessoa, chave: v ? v.chave : Infinity, vencimento: v ? br(v.ano, v.mes, v.dia) : "" });
  }
  return out.sort((a, b) => (a.chave === b.chave ? 0 : a.chave < b.chave ? -1 : 1));
}

export function resumoContas(linhas = []) {
  const r = { total: 0, qtd: linhas.length, vencido: 0, qtdVencido: 0, hoje: 0, qtdHoje: 0, aVencer: 0, semData: 0 };
  for (const { l, situacao } of linhas) {
    const v = Number(l.valor) || 0;
    r.total += v;
    if (situacao === "vencida") { r.vencido += v; r.qtdVencido++; }
    else if (situacao === "hoje") { r.hoje += v; r.qtdHoje++; }
    else if (situacao === "a_vencer") r.aVencer += v;
    else r.semData += v;
  }
  for (const k of ["total", "vencido", "hoje", "aVencer", "semData"]) r[k] = Math.round(r[k] * 100) / 100;
  return r;
}

/**
 * Parcelas de uma conta nova. `meses` são os meses de competência contados a
 * partir de janeiro de `base.ano` (12 = janeiro do ano seguinte). O vencimento
 * digitado vale para a 1ª parcela e anda um mês por parcela. Só a 1ª parcela
 * pode nascer paga.
 */
export function parcelasDaConta(base, meses = []) {
  const anoBase = Number(base.ano) || hojeSP().ano;
  let anoV, mesV, dia;
  if (dataValidaCompleta(base.dataVencimento)) {
    const [d, m, a] = String(base.dataVencimento).split("/").map(Number);
    [dia, mesV, anoV] = [d, m - 1, a];
  } else {
    dia = parseInt(base.diaVencimento || String(base.dataVencimento || base.data || "").split("/")[0], 10);
    if (!(dia >= 1 && dia <= 31)) dia = 10;
    [mesV, anoV] = [meses[0] ?? 0, anoBase];
  }
  return meses.map((m, i) => {
    const t = anoV * 12 + mesV + (m - (meses[0] ?? 0));
    const ano = Math.floor(t / 12), mes0 = ((t % 12) + 12) % 12;
    const venc = br(ano, mes0, Math.min(dia, new Date(ano, mes0 + 1, 0).getDate()));
    const paga = i === 0 && dataValidaCompleta(base.dataPagamento);
    return {
      ...base,
      mes: ((m % 12) + 12) % 12, ano: anoBase + Math.floor(m / 12),
      data: paga ? base.dataPagamento : venc,
      dataVencimento: venc,
      dataPagamento: paga ? base.dataPagamento : "",
      status: paga ? "pago" : "previsto",
    };
  });
}
