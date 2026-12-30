// ============================================================================
// inconsistencias.js — relatório de inconsistências financeiras (somente leitura).
//
// Junta num lugar o que hoje se descobre por acaso: recebimento sem cliente,
// pagamento confirmado que continua cobrado, cobrança paga sem lançamento,
// possível duplicidade, possível registro de teste. Nada é corrigido aqui: cada
// grupo aponta a tela onde se resolve. Não adivinha: o que não dá para afirmar
// vem como "para conferir", não como erro.
// ============================================================================
import { resumoRecebiveis, hojeSP, dataCaixa, ehReservaPendente } from "./financeiro.js";
import { ehOperacional } from "./indicadores.js";
import { sugerirConciliacoes } from "./conciliacao.js";

const arred2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const TEXTO_DE_TESTE = /\b(qa|teste|testes|test)\b/i;
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const SEVERIDADES = { alta: "Corrigir", media: "Conferir", info: "Informativo" };

const item = (id, nome, info, valor, extra = {}) => ({ id, nome: nome || "—", info: info || "", valor: Number(valor) || 0, ...extra });

/**
 * { lancamentos, cobrancas, boletos, hoje, nomeCliente(l) } → { grupos, totalItens }
 * Só devolve grupos com itens. Cada grupo: { id, titulo, explica, severidade, tab, acao, itens, total }.
 */
export function relatorioInconsistencias({ lancamentos = [], cobrancas = [], boletos = [], hoje = hojeSP(), nomeCliente = (l) => l?.clienteNome || "" } = {}) {
  const grupos = [];
  const add = (g, itens) => { if (itens.length) grupos.push({ ...g, itens, total: arred2(itens.reduce((s, x) => s + x.valor, 0)) }); };
  const reais = lancamentos.filter((l) => l?.teste !== true);
  const nome = (l) => nomeCliente(l) || l?.descricao || "—";

  // --- pagamento confirmado, mas o título segue em aberto (continua na inadimplência) ---
  const cobPorId = new Map(cobrancas.map((c) => [String(c.id), c]));
  const bolPorId = new Map(boletos.map((b) => [String(b.id), b]));
  add({ id: "pago_sem_baixa", severidade: "alta", titulo: "Pago no Asaas ou no banco, mas o título segue em aberto", tab: "inadimplencia", acao: "Dar baixa",
    explica: "A cobrança ou o boleto consta como pago e o lançamento ligado a ele ainda está previsto: o cliente aparece como devedor sem dever." },
  reais.filter((l) => l.tipo === "entrada" && l.status === "previsto" && (
    (l.cobrancaId && cobPorId.get(String(l.cobrancaId))?.status === "pago") || (l.boletoId && bolPorId.get(String(l.boletoId))?.status === "pago")
  )).map((l) => item(l.id, nome(l), l.descricao, l.valor)));

  // --- cobrança do Asaas paga que não virou lançamento (fica fora do DRE e do caixa) ---
  const comLancamento = new Set(reais.filter((l) => l.cobrancaId).map((l) => String(l.cobrancaId)));
  add({ id: "cobranca_sem_lancamento", severidade: "media", titulo: "Cobrança paga sem lançamento no financeiro", tab: "online", acao: "Ver recebimentos online",
    explica: "O dinheiro entrou pelo Asaas, mas não há lançamento: não aparece no DRE, no fluxo de caixa nem na Controladoria." },
  cobrancas.filter((c) => c.status === "pago" && !c.teste && !c.lancamentoId && !comLancamento.has(String(c.id)))
    .map((c) => item(c.id, c.cliente, [c.origem, c.descricao].filter(Boolean).join(" · "), c.valorPago ?? c.valor)));

  // --- recebimentos pagos sem cliente / sem subcategoria / sem conta ---
  const pagosOperacionais = reais.filter((l) => l.tipo === "entrada" && l.status === "pago" && ehOperacional(l));
  add({ id: "sem_cliente", severidade: "alta", titulo: "Recebimentos sem cliente vinculado", tab: "recebimentos", acao: "Vincular",
    explica: "Sem cliente não há histórico, contrato nem inadimplência confiável." },
  pagosOperacionais.filter((l) => !l.clienteId).map((l) => item(l.id, l.descricao, l.dataPagamento || l.data, l.valor)));
  add({ id: "sem_subcategoria", severidade: "media", titulo: "Receitas sem subcategoria", tab: "extrato", acao: "Classificar",
    explica: "Entram no total, mas ficam sem serviço no DRE e na receita por serviço." },
  pagosOperacionais.filter((l) => !String(l.subcategoria || "").trim()).map((l) => item(l.id, nome(l), l.descricao, l.valor)));
  add({ id: "sem_conta", severidade: "alta", titulo: "Movimento pago sem conta bancária", tab: "extrato", acao: "Escolher a conta",
    explica: "Sem conta o saldo bancário e a conciliação ficam errados." },
  reais.filter((l) => l.status === "pago" && !l.contaId && !l.transferenciaId && (l.tipo === "entrada" || l.tipo === "saida")).map((l) => item(l.id, nome(l), l.descricao, l.valor)));

  // --- títulos que talvez já tenham sido pagos (conciliação segura) ---
  const sug = sugerirConciliacoes(reais);
  add({ id: "possivel_pago", severidade: "media", titulo: "Título que parece já ter sido pago", tab: "inadimplencia", acao: "Conciliar",
    explica: "Há um pagamento do mesmo cliente, valor e competência. Confirmação sempre manual." },
  sug.map((s) => item(s.previsto.id, nome(s.previsto), `${s.nivel === "alta" ? "alta" : "média"} confiança · ${s.motivos.join(", ")}`, s.previsto.valor)));

  // --- datas ---
  const resumo = resumoRecebiveis(reais, hoje);
  add({ id: "vencimento_invalido", severidade: "alta", titulo: "Título sem vencimento válido", tab: "receber", acao: "Corrigir a data",
    explica: "Sem data não dá para saber se está vencido: o título não entra em nenhuma cobrança." },
  resumo.itens.filter((x) => x.classe === "inconsistente").map((x) => item(x.l.id, nome(x.l), x.l.descricao, x.saldo)));

  // --- reserva avulsa sem pagamento (regra: pagamento antecipado) ---
  add({ id: "reserva_sem_pagamento", severidade: "info", titulo: "Reserva avulsa vencida sem pagamento", tab: "receber", acao: "Ver reservas",
    explica: "Reserva avulsa deve ser paga antes. Não conta como inadimplência; fica aqui para a recepção decidir." },
  reais.filter((l) => l.tipo === "entrada" && ehReservaPendente(l)).filter((l) => {
    const v = l.dataVencimento || l.data; const m = String(v || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m && (+m[3] * 10000 + +m[2] * 100 + +m[1]) < hoje.chave;
  }).map((l) => item(l.id, nome(l), l.descricao, l.valor)));

  // --- possível duplicidade (para conferir: duas salas iguais no mesmo dia são legítimas) ---
  const dup = new Map();
  for (const l of pagosOperacionais.filter((x) => x.clienteId)) {
    const c = dataCaixa(l);
    const k = [l.clienteId, Math.round(l.valor * 100), c ? c.chave : "?", l.contaId || ""].join("|");
    (dup.get(k) || dup.set(k, []).get(k)).push(l);
  }
  add({ id: "possivel_duplicidade", severidade: "media", titulo: "Pagamentos idênticos no mesmo dia (possível duplicidade)", tab: "extrato", acao: "Conferir",
    explica: "Mesmo cliente, valor, dia e conta. Pode ser legítimo (dois espaços iguais); confira antes de excluir." },
  [...dup.values()].filter((g) => g.length > 1).map((g) => item(g[0].id, nome(g[0]), `${g.length} lançamentos iguais · ${g[0].dataPagamento || g[0].data || ""}`, g[0].valor * g.length)));

  // --- possível registro de teste ainda não marcado ---
  const testeLanc = reais.filter((l) => TEXTO_DE_TESTE.test(semAcento(`${l.descricao || ""} ${l.clienteNome || ""}`)));
  const testeCob = cobrancas.filter((c) => !c.teste && TEXTO_DE_TESTE.test(semAcento(`${c.cliente || ""} ${c.descricao || ""}`)));
  add({ id: "possivel_teste", severidade: "media", titulo: "Possíveis registros de teste (QA) em produção", tab: null, acao: null,
    explica: "O texto indica teste. Marque como teste para sair dos indicadores e da inadimplência (a marca não apaga nada)." },
  [
    ...testeLanc.map((l) => item(l.id, nome(l), `lançamento · ${l.descricao || ""}`, l.valor, { marcavel: "lancamento" })),
    ...testeCob.map((c) => item(c.id, c.cliente, `cobrança Asaas · ${c.descricao || ""}`, c.valor, { marcavel: "cobranca" })),
  ]);

  return { grupos, totalItens: grupos.reduce((s, g) => s + g.itens.length, 0) };
}
