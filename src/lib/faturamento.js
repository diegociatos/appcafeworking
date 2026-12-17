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

function pagamentoDe(pago, em, vencimento, hoje, statusVencido) {
  if (pago) return { estado: "pago", em: em || null, dias: 0 };
  const dias = vencimento ? diasEntreISO(vencimento, hoje) : 0;
  if (dias > 0 || statusVencido) return { estado: "vencido", em: null, dias: Math.max(0, dias) };
  return { estado: "aberto", em: null, dias: 0 };
}

const notaDe = (n) => (n ? { numero: n.numero || "", pdfUrl: n.pdfUrl || "" } : null);

/** Títulos faturados da unidade. `envios` null = não foi possível consultar os e-mails. */
export function montarFaturamento({ boletos = [], cobrancas = [], lancamentos = [], notas = [], envios = [], hoje = hojeBRT() }) {
  const porBoleto = new Map(), porCobranca = new Map();
  for (const l of lancamentos) {
    if (l.tipo !== "entrada") continue;
    // se houver mais de um lançamento para o mesmo título, o pago manda
    if (l.boletoId && porBoleto.get(l.boletoId)?.status !== "pago") porBoleto.set(l.boletoId, l);
    if (l.cobrancaId && porCobranca.get(l.cobrancaId)?.status !== "pago") porCobranca.set(l.cobrancaId, l);
  }
  const validas = notas.filter((n) => n.status !== "cancelada" && n.status !== "simulada" && n.status !== "erro");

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
      nota: notaDe(validas.find((n) => n.boletoId === b.id)),
      pdfUrl: b.pdfUrl || "", lancamentoId: l?.id || null, contratoId: l?.contratoId || null,
    };
  });

  const deCobrancas = cobrancas.filter((c) => !COBRANCA_FORA.has(c.status)).map((c) => {
    const l = porCobranca.get(c.id);
    const pago = c.status === "pago" || l?.status === "pago";
    return {
      chave: `a:${c.id}`, origem: "asaas", id: c.id,
      cliente: c.cliente || "", documento: c.documento || "", destinatario: c.email || "",
      valor: Number(c.valor) || 0, valorRecebido: pago ? Number(valorRecebido(c)) || 0 : 0,
      vencimento: String(c.vencimento || "").slice(0, 10), emissao: c.criadaEm || "",
      forma: FORMAS[String(c.tipo || "").toLowerCase()] || "Asaas", email: emailDoTitulo(envios, "fatura", c.invoiceUrl),
      pagamento: pagamentoDe(pago, c.pagoEm, c.vencimento, hoje, c.status === "vencido"),
      nota: notaDe(validas.find((n) => n.cobrancaId === c.id || (c.notaId && n.id === c.notaId))),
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
};

function noMes(data, ano, mes) {
  const c = competenciaBRT(data);
  return !!c && c.ano === ano && c.mes === mes;
}

/** `mes` de 0 a 11. `base`: "vencimento" ou "emissao". */
export function filtrar(titulos, { ano, mes, base = "vencimento", situacao = "todas", busca = "" }) {
  const termo = semAcento(busca), digitos = soDigitos(busca);
  return titulos.filter((t) => {
    if (!noMes(t[base], ano, mes)) return false;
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

/** Contratos ativos que deveriam ter cobrança vencendo no mês e não têm nenhum título. */
export function contratosSemFaturamento(contratos = [], titulos = [], { ano, mes }) {
  const comp = ano * 12 + mes;
  const doMes = titulos.filter((t) => noMes(t.vencimento, ano, mes));
  const ids = new Set(doMes.map((t) => t.contratoId).filter(Boolean));
  const docs = new Set(doMes.map((t) => soDigitos(t.documento)).filter(Boolean));
  const nomes = new Set(doMes.map((t) => semAcento(t.cliente)).filter(Boolean));
  return contratos.filter((c) => {
    if (c.status !== "ativo") return false;
    const inicio = Number(c.anoInicial) * 12 + Number(c.mesInicial);
    if (!Number.isFinite(inicio)) return false;
    const vigente = c.periodicidade === "anual"
      ? comp === inicio
      : comp >= inicio && comp < inicio + Math.max(1, Number(c.meses) || 1);
    if (!vigente) return false;
    const doc = soDigitos(c.documento);
    return !(ids.has(c.id) || (doc && docs.has(doc)) || nomes.has(semAcento(c.cliente)));
  });
}
