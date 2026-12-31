// ============================================================================
// Aba Faturamento CafeWorking — regras puras.
//
// "Faturado" = boleto emitido no banco ou cobrança gerada no Asaas, exceto o que
// foi cancelado/estornado. Cada título junta o que está espalhado:
//   • pagamento: o status do boleto/cobrança OU o lançamento ligado a ele estar
//     pago (o webhook do Inter não entrega evento, a baixa vem pelo lançamento);
//   • e-mail: as linhas de `notificacoes` do mesmo boleto (linha digitável) ou
//     da mesma cobrança (link da fatura), valendo o melhor resultado;
//   • nota fiscal: pelo boleto, pela cobrança ou pelo nota_id da cobrança.
// ============================================================================

import { competenciaBRT, hojeBRT, valorRecebido } from "./recebimentosOnline.js";
import { diasEntreISO } from "./inadimplencia.js";
import { dataBRdeISO } from "./contasPR.js";

const arred2 = (n) => Math.round(n * 100) / 100;
const soDigitos = (s) => String(s || "").replace(/\D/g, "");
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const BOLETO_FORA = new Set(["cancelado", "erro"]);
const COBRANCA_FORA = new Set(["cancelado", "estornado"]);
const FORMAS = { pix: "PIX", boleto: "Boleto", cartao: "Cartão", credit_card: "Cartão" };

function emailDoTitulo(envios, campo, valor) {
  if (envios === null) return { estado: "indisponivel", em: null };
  const meus = valor ? envios.filter((e) => e[campo] === valor) : [];
  const primeiro = (coluna) => meus.map((e) => e[coluna]).filter(Boolean).sort()[0] || null;
  const confirmou = primeiro("confirmed_at");
  if (confirmou) return { estado: "confirmou", em: confirmou };
  const abriu = primeiro("opened_at");
  if (abriu) return { estado: "abriu", em: abriu };
  const enviados = meus.filter((e) => e.status === "enviado" || e.sent_at).map((e) => e.sent_at).filter(Boolean).sort();
  if (enviados.length) return { estado: "enviado", em: enviados[enviados.length - 1] };
  if (meus.some((e) => e.status === "erro")) return { estado: "falhou", em: null };
  return { estado: "sem_registro", em: null };
}

// O banco grava o dia do pagamento como meia-noite UTC ("2026-12-24 00:00:00+00"). Lido como
// instante e convertido para Brasília, vira 23/12. Meia-noite UTC é só a data: fica "AAAA-MM-DD".
// Instante real (hora diferente de 00:00:00) segue como veio.
const MEIA_NOITE_UTC = /^(\d{4}-\d{2}-\d{2})[T ]00:00:00(?:\.0+)?(?:Z|[+-]00(?::?00)?)$/;
export const diaDoPagamento = (em) => {
  const m = MEIA_NOITE_UTC.exec(String(em || ""));
  return m ? m[1] : em || null;
};

function pagamentoDe(pago, em, vencimento, hoje, statusVencido) {
  if (pago) return { estado: "pago", em: diaDoPagamento(em), dias: 0 };
  const dias = vencimento ? diasEntreISO(vencimento, hoje) : 0;
  if (dias > 0 || statusVencido) return { estado: "vencido", em: null, dias: Math.max(0, dias) };
  return { estado: "aberto", em: null, dias: 0 };
}

const notaDe = (n) => (n ? { numero: n.numero || "", pdfUrl: n.pdfUrl || "", estado: n.status === "processando" ? "processando" : "emitida" } : null);

/** Nota válida do título: a autorizada vale mais que a que ainda processa. Sem válida, nota com erro = falha. */
function notaDoTitulo(candidatas) {
  const validas = candidatas.filter((n) => n.status !== "cancelada" && n.status !== "simulada" && n.status !== "erro");
  const nota = notaDe(validas.find((n) => n.status === "autorizada") || validas[0]);
  const falha = !nota && candidatas.some((n) => n.status === "erro");
  return { nota, notaEstado: nota ? nota.estado : falha ? "falha" : "sem_nota" };
}

// Competência: o mês da parcela do contrato (lançamento ligado); sem lançamento, o mês do vencimento.
function competenciaDe(l, vencimento) {
  if (l && Number.isInteger(Number(l.ano)) && Number(l.ano) > 2000 && l.mes != null && Number.isInteger(Number(l.mes))) {
    return `${Number(l.ano)}-${String(Number(l.mes) + 1).padStart(2, "0")}-01`;
  }
  return vencimento ? `${String(vencimento).slice(0, 7)}-01` : "";
}

/** Títulos faturados da unidade. `envios` null = não foi possível consultar os e-mails. */
export function montarFaturamento({ boletos = [], cobrancas = [], lancamentos = [], notas = [], envios = [], hoje = hojeBRT() }) {
  const porBoleto = new Map(), porCobranca = new Map();
  for (const l of lancamentos) {
    if (l.tipo !== "entrada") continue;
    // se houver mais de um lançamento para o mesmo título, o pago manda
    if (l.boletoId && porBoleto.get(l.boletoId)?.status !== "pago") porBoleto.set(l.boletoId, l);
    if (l.cobrancaId && porCobranca.get(l.cobrancaId)?.status !== "pago") porCobranca.set(l.cobrancaId, l);
  }

  const deBoletos = boletos.filter((b) => !BOLETO_FORA.has(b.status)).map((b) => {
    const l = porBoleto.get(b.id);
    const pago = b.status === "pago" || l?.status === "pago";
    return {
      chave: `b:${b.id}`, origem: "boleto", id: b.id,
      cliente: b.sacado || "", documento: b.sacadoDocumento || "", destinatario: b.sacadoEmail || "",
      valor: Number(b.valor) || 0, valorRecebido: pago ? Number(b.valor) || 0 : 0,
      vencimento: String(b.vencimento || "").slice(0, 10), emissao: b.criadoEm || b.createdAt || "",
      forma: "Boleto", email: emailDoTitulo(envios, "linha", b.linhaDigitavel),
      pagamento: pagamentoDe(pago, b.pagoEm, b.vencimento, hoje, b.status === "vencido"),
      ...notaDoTitulo(notas.filter((n) => n.boletoId === b.id)),
      competencia: competenciaDe(l, b.vencimento),
      pdfUrl: b.pdfUrl || "", lancamentoId: l?.id || null, contratoId: l?.contratoId || null,
    };
  });

  // cobrança de teste (QA) não é faturamento: mesma regra dos indicadores
  const deCobrancas = cobrancas.filter((c) => !COBRANCA_FORA.has(c.status) && !c.teste).map((c) => {
    const l = porCobranca.get(c.id);
    const pago = c.status === "pago" || l?.status === "pago";
    return {
      chave: `a:${c.id}`, origem: "asaas", id: c.id,
      cliente: c.cliente || "", documento: c.documento || "", destinatario: c.email || "",
      valor: Number(c.valor) || 0, valorRecebido: pago ? Number(valorRecebido(c)) || 0 : 0,
      vencimento: String(c.vencimento || "").slice(0, 10), emissao: c.criadaEm || "",
      forma: FORMAS[String(c.tipo || "").toLowerCase()] || "Asaas", email: emailDoTitulo(envios, "fatura", c.invoiceUrl),
      pagamento: pagamentoDe(pago, c.pagoEm, c.vencimento, hoje, c.status === "vencido"),
      ...notaDoTitulo(notas.filter((n) => n.cobrancaId === c.id || (c.notaId && n.id === c.notaId))),
      competencia: competenciaDe(l, c.vencimento),
      pdfUrl: c.boletoUrl || c.invoiceUrl || "", lancamentoId: l?.id || null, contratoId: l?.contratoId || null,
    };
  });

  return [...deBoletos, ...deCobrancas].sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.cliente.localeCompare(b.cliente, "pt-BR"));
}

export const naoRecebeu = (t) => t.pagamento.estado !== "pago" && (t.email.estado === "falhou" || t.email.estado === "sem_registro");

const SITUACOES = {
  todas: () => true,
  recebido: (t) => t.pagamento.estado === "pago",
  aberto: (t) => t.pagamento.estado === "aberto",
  vencido: (t) => t.pagamento.estado === "vencido",
  nao_receberam: naoRecebeu,
  sem_nota: (t) => t.notaEstado === "sem_nota",
  nota_falha: (t) => t.notaEstado === "falha",
  nota_processando: (t) => t.notaEstado === "processando",
};

function noMes(data, ano, mes) {
  const c = competenciaBRT(data);
  return !!c && c.ano === ano && c.mes === mes;
}

/** Data do título pela base escolhida: vencimento, emissão, pagamento ou competência (mês da parcela). */
export const dataPelaBase = (t, base) => (base === "pagamento" ? t.pagamento?.em || "" : t[base] || "");

/** `mes` de 0 a 11. `base`: "vencimento", "emissao", "pagamento" ou "competencia". */
export function filtrar(titulos, { ano, mes, base = "vencimento", situacao = "todas", busca = "" }) {
  const termo = semAcento(busca), digitos = soDigitos(busca);
  return titulos.filter((t) => {
    if (!noMes(dataPelaBase(t, base), ano, mes)) return false;
    if (!(SITUACOES[situacao] || SITUACOES.todas)(t)) return false;
    if (!termo) return true;
    return semAcento(t.cliente).includes(termo) || (digitos.length >= 4 && soDigitos(t.documento).includes(digitos));
  });
}

export function resumir(titulos) {
  const r = { faturado: 0, recebido: 0, aberto: 0, vencido: 0 };
  const clientes = new Set();
  let qtd = 0;
  for (const t of titulos) {
    r.faturado += t.valor;
    if (t.pagamento.estado === "pago") r.recebido += t.valorRecebido;
    else r[t.pagamento.estado] += t.valor;
    if (naoRecebeu(t)) {
      qtd += 1;
      clientes.add(soDigitos(t.documento) || semAcento(t.cliente));
    }
  }
  for (const k of Object.keys(r)) r[k] = arred2(r[k]);
  return { ...r, naoReceberam: { qtd, clientes: clientes.size } };
}

/** Resumo das notas fiscais dos títulos: emitidas, em processamento, com falha e sem nota (e quantas das sem nota já foram pagas). */
export function resumirNotas(titulos = []) {
  const r = { emitida: 0, processando: 0, falha: 0, sem_nota: 0, semNotaPagas: 0, valorSemNota: 0 };
  for (const t of titulos) {
    r[t.notaEstado || "sem_nota"] += 1;
    if ((t.notaEstado || "sem_nota") === "sem_nota") {
      r.valorSemNota += t.valor;
      if (t.pagamento.estado === "pago") r.semNotaPagas += 1;
    }
  }
  r.valorSemNota = arred2(r.valorSemNota);
  return r;
}

/** Mês de início do contrato (ano*12 + mês). Sem ano gravado vale o ano atual, como no store (anoInicialContrato). */
const inicioDoContrato = (c) => Number(c.anoInicial ?? Number(hojeBRT().slice(0, 4))) * 12 + Number(c.mesInicial || 0);

/** Contrato ativo e vigente no mês (mensal: dentro do prazo; anual: só no mês de início). */
export function vigenteNoMes(c, { ano, mes }) {
  if (c.status !== "ativo") return false;
  const comp = ano * 12 + mes;
  const inicio = inicioDoContrato(c);
  if (!Number.isFinite(inicio)) return false;
  return c.periodicidade === "anual" ? comp === inicio : comp >= inicio && comp < inicio + Math.max(1, Number(c.meses) || 1);
}

/** Contratos ativos que deveriam ter cobrança vencendo no mês e não têm nenhum título. */
export function contratosSemFaturamento(contratos = [], titulos = [], { ano, mes }) {
  const doMes = titulos.filter((t) => noMes(t.vencimento, ano, mes));
  const ids = new Set(doMes.map((t) => t.contratoId).filter(Boolean));
  const docs = new Set(doMes.map((t) => soDigitos(t.documento)).filter(Boolean));
  const nomes = new Set(doMes.map((t) => semAcento(t.cliente)).filter(Boolean));
  return contratos.filter((c) => {
    if (!vigenteNoMes(c, { ano, mes })) return false;
    const doc = soDigitos(c.documento);
    return !(ids.has(c.id) || (doc && docs.has(doc)) || nomes.has(semAcento(c.cliente)));
  });
}

/**
 * Lançamento previsto de um boleto emitido sem parcela de contrato para ele. Sem isto o boleto
 * existe no banco mas não aparece em Contas a Receber, e o pagamento dele não tem onde ser baixado.
 * `ctx`: { clienteId, contratoId, descricao, subcategoria }. A conta bancária fica em branco:
 * quem dá a baixa escolhe. Devolve null se o boleto não tem id ou vencimento válido.
 */
export function lancamentoDoBoleto(boleto, ctx = {}) {
  const venc = String(boleto?.vencimento || "").slice(0, 10);
  const dataBR = dataBRdeISO(venc);
  if (!boleto?.id || !dataBR) return null;
  const l = {
    tipo: "entrada", status: "previsto", boletoId: boleto.id,
    descricao: ctx.descricao || `Boleto · ${boleto.sacado || "cliente"}`,
    categoria: "Receita Operacional Bruta", subcategoria: ctx.subcategoria || "",
    valor: Number(boleto.valor) || 0,
    data: dataBR, dataVencimento: dataBR, mes: Number(venc.slice(5, 7)) - 1, ano: Number(venc.slice(0, 4)),
    origem: "boleto",
  };
  if (ctx.clienteId) l.clienteId = ctx.clienteId;
  if (ctx.contratoId) { l.contratoId = ctx.contratoId; l.recorrente = true; }
  return l;
}

/** Contratos mensais ainda "ativos" cuja última parcela veio antes do mês: não geram mais parcela. */
export function contratosPrazoEncerrado(contratos = [], { ano, mes }) {
  const comp = ano * 12 + mes;
  return contratos.filter((c) => {
    if (c.status !== "ativo" || c.periodicidade === "anual") return false;
    const inicio = inicioDoContrato(c);
    if (!Number.isFinite(inicio)) return false;
    return comp >= inicio + Math.max(1, Number(c.meses) || 1);
  });
}
