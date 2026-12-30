// ============================================================================
// indicadores.js — fonte única dos indicadores financeiros.
//
// Antes, Dashboard, Visão Geral, Controladoria e Inadimplência montavam cada um
// a própria soma, com regime (caixa × competência), filtro de "o que não é
// receita" e unidade de contagem diferentes — daí os números que não batiam.
// Aqui cada conceito tem UMA definição, com o regime dito por extenso, e devolve
// os itens que compõem o valor (para o clique que abre os lançamentos).
//
// Puro e sem React: tudo recebe entrada e devolve saída (tests/indicadores.test.js).
// ============================================================================
import { ehNaoComercial, ehTeste, dataCaixa } from "./financeiro.js";
import { ehTransferencia } from "./transferencias.js";
import { noPeriodo } from "./dateUtils.js";

export const REGIMES = {
  caixa: { id: "caixa", rotulo: "Caixa", explica: "pelo dia em que o dinheiro entrou ou saiu" },
  competencia: { id: "competencia", rotulo: "Competência", explica: "pelo mês de referência do lançamento" },
};

const arred2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const soma = (itens) => arred2(itens.reduce((s, l) => s + (Number(l.valor) || 0), 0));

/**
 * Movimento operacional: fora transferência entre contas, aporte, aplicação,
 * resgate e dividendo. É o ÚNICO filtro de "isto é receita/despesa do negócio"
 * (antes havia dois, `semTransferencias` e `ehNaoComercial`, que davam resultados
 * diferentes para o mesmo mês). Registro marcado como TESTE também fica fora.
 */
export const ehOperacional = (l) => !ehNaoComercial(l) && !ehTransferencia(l) && !ehTeste(l);

const noMesPorCaixa = (l, ano, mes) => {
  const c = dataCaixa(l);
  return !!c && c.ano === ano && c.mes === mes;
};

/**
 * Entradas, saídas e resultado de um mês.
 *   regime "caixa": só o que foi PAGO, no mês da data do pagamento.
 *   regime "competencia": lançamentos do mês de referência; por padrão só os
 *     pagos; `incluirPrevisto` soma também os ainda a receber/pagar (realizado +
 *     provisionado). Título "conciliado" (já satisfeito por outro pagamento)
 *     nunca entra, para não contar duas vezes.
 * Devolve { regime, entradas, saidas, resultado, itensEntrada, itensSaida }.
 */
export function movimentoDoPeriodo(lancamentos = [], { ano, mes, regime = "caixa", incluirPrevisto = false } = {}) {
  const base = lancamentos.filter((l) => ehOperacional(l) && (l.tipo === "entrada" || l.tipo === "saida"));
  const noPeriodoDe = (l) => {
    if (regime === "caixa") return l.status === "pago" && noMesPorCaixa(l, ano, mes);
    const statusOk = l.status === "pago" || (incluirPrevisto && l.status === "previsto");
    return statusOk && noPeriodo(l, ano, mes);
  };
  const dentro = base.filter(noPeriodoDe);
  const itensEntrada = dentro.filter((l) => l.tipo === "entrada");
  const itensSaida = dentro.filter((l) => l.tipo === "saida");
  const entradas = soma(itensEntrada);
  const saidas = soma(itensSaida);
  return { regime, entradas, saidas, resultado: arred2(entradas - saidas), itensEntrada, itensSaida };
}

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Chave do cliente de um título: o id; sem id, o nome (normalizado); sem nenhum dos dois, null. */
export function chaveDoCliente(l) {
  if (l?.clienteId) return `id:${l.clienteId}`;
  const nome = semAcento(l?.clienteNome);
  return nome ? `nome:${nome}` : null;
}

/**
 * Inadimplência a partir dos itens vencidos de `resumoRecebiveis` ({ l, saldo }).
 * Cliente inadimplente = cliente DISTINTO com título vencido. Título sem cliente
 * identificado NÃO vira cliente (antes, no Dashboard, cada um contava como um):
 * aparece à parte em `titulosSemCliente`.
 */
export function inadimplencia(itensVencidos = []) {
  const clientes = new Set();
  let titulosSemCliente = 0;
  let valorSemCliente = 0;
  let total = 0;
  for (const x of itensVencidos) {
    const valor = Number(x.saldo ?? x.l?.valor) || 0;
    total += valor;
    const chave = chaveDoCliente(x.l);
    if (chave) clientes.add(chave);
    else { titulosSemCliente += 1; valorSemCliente += valor; }
  }
  return {
    clientes: clientes.size,
    titulos: itensVencidos.length,
    titulosSemCliente,
    valorSemCliente: arred2(valorSemCliente),
    total: arred2(total),
  };
}

/**
 * Números de uma unidade, calculados dos dados (nunca de campo gravado no cadastro).
 * Cliente ativo = da unidade e não inativo. Receita do mês = entradas pagas por
 * competência (mesma regra do Painel Executivo).
 */
export function resumoDaUnidade(unidadeId, { clientes = [], lancamentos = [], ano, mes } = {}) {
  const membros = clientes.filter((c) => c.unidadeId === unidadeId && c.status !== "inativo").length;
  const receitaMes = movimentoDoPeriodo(lancamentos.filter((l) => l.unidadeId === unidadeId), { ano, mes, regime: "competencia" }).entradas;
  return { membros, receitaMes };
}