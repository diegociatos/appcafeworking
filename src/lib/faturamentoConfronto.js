// ============================================================================
// Contratado × faturado × recebido (auditoria 30/12, seção 7).
//
//   Contratado = mensalidade (valorMensal) dos contratos ATIVOS e vigentes no mês
//                (mensal: dentro do prazo; anual: só no mês de início).
//   Faturado   = boletos e cobranças do Asaas do mês (não cancelados, sem teste),
//                já montados por montarFaturamento.
//   Recebido   = o que dos títulos faturados já foi pago.
//
// O título é ligado ao cliente do contrato por contratoId, depois por documento e
// por nome. Título sem contrato é "avulso" (day pass, sala, venda pelo site...) e
// fica fora do confronto com o contrato, mas aparece à parte. Puro e sem React.
// ============================================================================

import { vigenteNoMes, dataPelaBase } from "./faturamento.js";
import { competenciaBRT } from "./recebimentosOnline.js";

const arred2 = (n) => Math.round(n * 100) / 100;
const soDigitos = (s) => String(s || "").replace(/\D/g, "");
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const TOLERANCIA = 0.005;

/** Chave estável do cliente: documento (só dígitos) ou, sem ele, o nome sem acento. */
export const chaveDoCliente = (documento, nome) => {
  const d = soDigitos(documento);
  return d.length >= 11 ? `d:${d}` : `n:${semAcento(nome)}`;
};

export const SITUACAO_CLIENTE = {
  nao_faturado: "Ainda Não Faturado",
  faturado_a_menos: "Faturado a Menos",
  faturado_acima: "Faturado Acima do Contrato",
  em_aberto: "Faturado e Em Aberto",
  recebido: "Faturado e Recebido",
  avulso: "Avulso (Sem Contrato)",
};

function situacaoDaLinha(r) {
  if (r.contratado <= 0) return "avulso";
  if (r.faturado <= TOLERANCIA) return "nao_faturado";
  if (r.faturado < r.contratado - TOLERANCIA) return "faturado_a_menos";
  if (r.faturado > r.contratado + TOLERANCIA) return "faturado_acima";
  return r.recebido >= r.faturado - TOLERANCIA ? "recebido" : "em_aberto";
}

/**
 * `titulos`: saída de montarFaturamento (todos; o filtro do mês é feito aqui pela `base`).
 * Devolve { linhas, totais } do mês (`mes` de 0 a 11).
 *   totais.contratos: contratado, faturado, recebido, aFaturar, aReceber (só clientes com contrato)
 *   totais.avulsos:   faturado, recebido, aReceber (títulos sem contrato)
 */
export function confrontoDoMes({ contratos = [], titulos = [], ano, mes, base = "vencimento" }) {
  const vigentes = contratos.filter((c) => vigenteNoMes(c, { ano, mes }));
  const doMes = titulos.filter((t) => {
    const comp = competenciaBRT(dataPelaBase(t, base));
    return !!comp && comp.ano === ano && comp.mes === mes;
  });

  const linhas = new Map();
  const linha = (chave, cliente, documento) => {
    if (!linhas.has(chave)) linhas.set(chave, { chave, cliente, documento, contratado: 0, faturado: 0, recebido: 0, contratos: [], titulos: [] });
    return linhas.get(chave);
  };

  const porContratoId = new Map(), porDocumento = new Map(), porNome = new Map();
  for (const c of vigentes) {
    const chave = chaveDoCliente(c.documento, c.cliente);
    const l = linha(chave, c.cliente || "Sem nome", c.documento || "");
    l.contratado += Number(c.valorMensal) || 0;
    l.contratos.push({ id: c.id, plano: c.plano || "", valor: Number(c.valorMensal) || 0 });
    porContratoId.set(c.id, chave);
    const d = soDigitos(c.documento);
    if (d.length >= 11) porDocumento.set(d, chave);
    if (c.cliente) porNome.set(semAcento(c.cliente), chave);
  }

  for (const t of doMes) {
    const d = soDigitos(t.documento);
    const chave = (t.contratoId && porContratoId.get(t.contratoId))
      || (d.length >= 11 && porDocumento.get(d))
      || porNome.get(semAcento(t.cliente))
      || null;
    const l = chave ? linhas.get(chave) : linha(chaveDoCliente(t.documento, t.cliente), t.cliente || "Sem nome", t.documento || "");
    l.faturado += t.valor;
    if (t.pagamento.estado === "pago") l.recebido += t.valorRecebido;
    l.titulos.push(t.chave);
  }

  const lista = [...linhas.values()].map((l) => {
    const r = { ...l, contratado: arred2(l.contratado), faturado: arred2(l.faturado), recebido: arred2(l.recebido) };
    r.situacao = situacaoDaLinha(r);
    r.aFaturar = r.contratado > 0 ? arred2(Math.max(0, r.contratado - r.faturado)) : 0;
    r.aReceber = arred2(Math.max(0, r.faturado - r.recebido));
    return r;
  }).sort((a, b) => b.contratado - a.contratado || b.faturado - a.faturado || a.cliente.localeCompare(b.cliente, "pt-BR"));

  const soma = (arr, k) => arred2(arr.reduce((s, r) => s + r[k], 0));
  const comContrato = lista.filter((r) => r.contratado > 0);
  const avulsos = lista.filter((r) => r.contratado <= 0);
  return {
    linhas: lista,
    totais: {
      contratos: {
        clientes: comContrato.length,
        contratado: soma(comContrato, "contratado"),
        faturado: soma(comContrato, "faturado"),
        recebido: soma(comContrato, "recebido"),
        aFaturar: soma(comContrato, "aFaturar"),
        aReceber: soma(comContrato, "aReceber"),
        naoFaturados: comContrato.filter((r) => r.situacao === "nao_faturado").length,
      },
      avulsos: {
        clientes: avulsos.length,
        faturado: soma(avulsos, "faturado"),
        recebido: soma(avulsos, "recebido"),
        aReceber: soma(avulsos, "aReceber"),
      },
    },
  };
}
