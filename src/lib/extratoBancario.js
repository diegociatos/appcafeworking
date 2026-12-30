// ============================================================================
// extratoBancario.js — importação do extrato (OFX/CSV) e conciliação segura.
//
// O extrato do banco é a fonte de verdade do que entrou e saiu. Aqui ele é lido
// (lerOFX, lerCSV), checado contra o que já foi importado (sem duplicar) e
// cruzado com os lançamentos pagos, sugerindo pares. NADA é conciliado sozinho:
// quem decide é a equipe; a exceção é o lote de sugestões "seguras", que só
// reúne pares sem concorrência e com sinais fortes, e também pede confirmação.
//
// Movimento importado: { id, unidadeId, contaId, data "AAAA-MM-DD", descricao,
// valor (com sinal: + entrada, − saída), fitid, chave, estado, lancamentoId,
// conciliadoEm, conciliadoPor, importadoEm }. Estados: "pendente" | "conciliado"
// | "ignorado". Puro e sem React (tests/extratoBancario.test.js).
// ============================================================================
import { dataCaixa } from "./financeiro.js";
import { ehOperacional } from "./indicadores.js";

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const centavos = (v) => Math.round((Number(v) + Number.EPSILON) * 100);
const dois = (n) => String(n).padStart(2, "0");

/** "1.234,56", "-1234.56", "R$ 1.234,56", "(50,00)" → número; null se não for valor. */
export function parseValor(txt, { decimalPonto = false } = {}) {
  let s = String(txt ?? "").trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/R\$|\s/g, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); } else if (s.startsWith("+")) s = s.slice(1);
  if (s.endsWith("-")) { neg = !neg; s = s.slice(0, -1); }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const temV = s.includes(","), temP = s.includes(".");
  if (decimalPonto) s = s.replace(/,/g, "");
  else if (temV && temP) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (temV) s = s.replace(",", ".");
  else if (temP && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // 1.234 = mil duzentos e trinta e quatro
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** "10/12/2026", "10/12/26", "2026-12-10", "20261210…" → "2026-12-10"; "" se inválida. */
export function parseData(txt) {
  const s = String(txt ?? "").trim();
  let a, m, d;
  let r;
  if ((r = s.match(/^(\d{4})-(\d{2})-(\d{2})/)) || (r = s.match(/^(\d{4})(\d{2})(\d{2})/))) [, a, m, d] = r;
  else if ((r = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) { [, d, m, a] = r; if (a.length === 2) a = `20${a}`; }
  else return "";
  const dt = new Date(Date.UTC(+a, +m - 1, +d));
  if (dt.getUTCFullYear() !== +a || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return "";
  return `${a}-${dois(+m)}-${dois(+d)}`;
}

/** OFX (SGML ou XML): um movimento por <STMTTRN>. Devolve { movimentos, erros[] }. */
export function lerOFX(texto) {
  const movimentos = [], erros = [];
  const blocos = String(texto || "").split(/<STMTTRN>/i).slice(1);
  const campo = (bloco, tag) => { const m = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i")); return m ? m[1].trim() : ""; };
  blocos.forEach((b, i) => {
    const data = parseData(campo(b, "DTPOSTED"));
    const valor = parseValor(campo(b, "TRNAMT"), { decimalPonto: true });
    if (!data || valor == null) { erros.push(`Movimento ${i + 1} do OFX sem data ou valor válido.`); return; }
    movimentos.push({ data, valor, descricao: campo(b, "MEMO") || campo(b, "NAME") || "", fitid: campo(b, "FITID") });
  });
  if (!blocos.length) erros.push("Nenhum movimento encontrado: o arquivo não parece um extrato OFX.");
  return { movimentos, erros };
}

const SINONIMOS = {
  data: ["data", "date", "dt", "data lancamento", "data movimento", "data mov"],
  descricao: ["descricao", "historico", "lancamento", "memo", "descricao do lancamento", "detalhes", "estabelecimento"],
  valor: ["valor", "amount", "montante", "valor (r$)", "valor r$"],
  credito: ["credito", "entrada", "entradas", "creditos"],
  debito: ["debito", "saida", "saidas", "debitos"],
  tipo: ["tipo", "d/c", "dc", "natureza"],
  id: ["id", "fitid", "documento", "numero documento", "n documento", "nsu"],
};

/** CSV de extrato (; ou ,). Aceita coluna Valor (com sinal) ou Crédito/Débito. */
export function lerCSV(texto) {
  const linhas = String(texto || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return { movimentos: [], erros: ["Arquivo vazio ou sem linhas de movimento."] };
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ";" : ",";
  const dividir = (l) => { // respeita aspas
    const out = []; let cur = "", asp = false;
    for (const ch of l) { if (ch === '"') asp = !asp; else if (ch === sep && !asp) { out.push(cur); cur = ""; } else cur += ch; }
    out.push(cur); return out.map((x) => x.trim());
  };
  const cab = dividir(linhas[0]).map(semAcento);
  const achar = (chave) => cab.findIndex((c) => SINONIMOS[chave].includes(c));
  const ix = Object.fromEntries(Object.keys(SINONIMOS).map((k) => [k, achar(k)]));
  const erros = [];
  if (ix.data < 0 || (ix.valor < 0 && ix.credito < 0 && ix.debito < 0)) {
    return { movimentos: [], erros: ["Não achei as colunas obrigatórias. Preciso de Data e de Valor (ou Crédito e Débito) na primeira linha."] };
  }
  const movimentos = [];
  linhas.slice(1).forEach((l, i) => {
    const c = dividir(l);
    const data = parseData(c[ix.data]);
    let valor = null;
    if (ix.valor >= 0) {
      valor = parseValor(c[ix.valor]);
      const t = semAcento(ix.tipo >= 0 ? c[ix.tipo] : "");
      if (valor != null && valor > 0 && /^(d|deb|debito|saida)/.test(t)) valor = -valor;
      if (valor != null && valor < 0 && /^(c|cred|credito|entrada)/.test(t)) valor = -valor;
    } else {
      const cr = parseValor(c[ix.credito]) || 0, de = parseValor(c[ix.debito]) || 0;
      valor = cr || de ? Math.abs(cr) - Math.abs(de) : null;
    }
    if (!data || valor == null || valor === 0) { erros.push(`Linha ${i + 2}: data ou valor inválido, ignorada.`); return; }
    movimentos.push({ data, valor, descricao: ix.descricao >= 0 ? c[ix.descricao] || "" : "", fitid: ix.id >= 0 ? c[ix.id] || "" : "" });
  });
  return { movimentos, erros };
}

/** Escolhe o leitor pelo conteúdo, não pela extensão. */
export function lerExtrato(texto) {
  return /<STMTTRN>/i.test(String(texto || "")) || /<OFX>/i.test(String(texto || "")) ? lerOFX(texto) : lerCSV(texto);
}

/**
 * Chave de duplicidade. Com FITID (OFX), conta+FITID. Sem ele, conta+data+valor+descrição,
 * mais o número da ocorrência dentro do arquivo (dois cafés iguais no mesmo dia são dois movimentos).
 */
export function chaveDoMovimento(contaId, m, ocorrencia = 1) {
  if (m.fitid) return `${contaId}|fitid:${m.fitid}`;
  return `${contaId}|${m.data}|${centavos(m.valor)}|${semAcento(m.descricao)}|#${ocorrencia}`;
}

/** Separa o que é novo do que já foi importado nesta conta. */
export function separarNovos(existentes = [], lidos = [], contaId) {
  const ja = new Set(existentes.filter((e) => e.contaId === contaId).map((e) => e.chave));
  const vistos = new Map();
  const novos = [], duplicados = [];
  for (const m of lidos) {
    const base = chaveDoMovimento(contaId, m, 1);
    const n = (vistos.get(base) || 0) + 1;
    vistos.set(base, n);
    const chave = m.fitid ? base : chaveDoMovimento(contaId, m, n);
    (ja.has(chave) ? duplicados : novos).push({ ...m, chave });
  }
  return { novos, duplicados };
}

/** Documento a gravar para cada movimento novo. */
export function montarMovimentos(novos, { unidadeId, contaId, agora = new Date().toISOString(), idBase = Date.now() }) {
  return novos.map((m, i) => ({
    id: `ext_${idBase}_${i}`, unidadeId, contaId, data: m.data, descricao: m.descricao, valor: m.valor, fitid: m.fitid || "",
    chave: m.chave, estado: "pendente", lancamentoId: null, importadoEm: agora,
  }));
}

const DIA = 86_400_000;
const diasEntre = (isoA, dateB) => { const [y, m, d] = isoA.split("-").map(Number); return Math.round((dateB.getTime() - new Date(y, m - 1, d).getTime()) / DIA); };

/**
 * Candidatos de conciliação para um movimento pendente: lançamento PAGO, da mesma
 * conta, do mesmo sentido (entrada↔crédito) e mesmo valor, ainda não conferido e não
 * usado por outro movimento, pago até 5 dias do movimento.
 * Pontos: valor 50 · mesmo dia +30 (até 2 dias +15) · nome do cliente na descrição +20.
 */
export function candidatosDoMovimento(mov, lancamentos = [], { usados = new Set() } = {}) {
  const tipo = mov.valor >= 0 ? "entrada" : "saida";
  const alvo = centavos(Math.abs(mov.valor));
  const desc = semAcento(mov.descricao);
  const out = [];
  for (const l of lancamentos) {
    if (l?.status !== "pago" || l.tipo !== tipo || l.conferidoExtrato || usados.has(l.id) || !ehOperacional(l)) continue;
    if (l.contaId && l.contaId !== mov.contaId) continue;
    if (centavos(l.valor) !== alvo) continue;
    const c = dataCaixa(l);
    if (!c) continue;
    const dias = Math.abs(diasEntre(mov.data, c.date));
    if (dias > 5) continue;
    let score = 50, motivos = ["mesmo valor"];
    if (dias === 0) { score += 30; motivos.push("mesmo dia"); } else if (dias <= 2) { score += 15; motivos.push(`${dias} dia(s) de diferença`); } else motivos.push(`${dias} dias de diferença`);
    const nome = semAcento(l.clienteNome || "");
    if (nome.length >= 4 && desc.includes(nome.split(" ")[0])) { score += 20; motivos.push("nome do cliente no histórico"); }
    out.push({ lancamento: l, score, motivos });
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Análise do extrato importado contra os lançamentos.
 * Devolve { itens: [{ mov, candidatos, sugestao|null, seguro }], semMovimento: [lançamentos pagos do período sem movimento] }.
 * "seguro" = candidato único (nenhum concorrente), pontuação ≥ 80 e o lançamento não é candidato
 * de nenhum outro movimento.
 */
export function analisarExtrato(movimentos = [], lancamentos = [], { contaId, periodo } = {}) {
  const doEscopo = movimentos.filter((m) => (!contaId || m.contaId === contaId) && (!periodo || m.data.slice(0, 7) === periodo));
  const usados = new Set(movimentos.filter((m) => m.estado === "conciliado" && m.lancamentoId).map((m) => m.lancamentoId));
  const pendentes = doEscopo.filter((m) => m.estado === "pendente");
  const candPorMov = new Map(pendentes.map((m) => [m.id, candidatosDoMovimento(m, lancamentos, { usados })]));
  const concorrencia = new Map();
  for (const lista of candPorMov.values()) for (const c of lista) concorrencia.set(c.lancamento.id, (concorrencia.get(c.lancamento.id) || 0) + 1);

  const itens = doEscopo.map((mov) => {
    const candidatos = candPorMov.get(mov.id) || [];
    const top = candidatos[0] || null;
    const seguro = Boolean(top && candidatos.length === 1 && top.score >= 80 && concorrencia.get(top.lancamento.id) === 1);
    return { mov, candidatos, sugestao: top, seguro };
  });

  const semMovimento = lancamentos.filter((l) => {
    if (l?.status !== "pago" || l.conferidoExtrato || !ehOperacional(l) || (contaId && l.contaId !== contaId) || usados.has(l.id)) return false;
    const c = dataCaixa(l);
    return c && (!periodo || `${c.ano}-${dois(c.mes + 1)}` === periodo);
  });
  return { itens, semMovimento };
}

/** Resumo do que o extrato importado diz do mês: entradas, saídas e saldo do movimento. */
export function resumoDoExtrato(movimentos = []) {
  const ativos = movimentos.filter((m) => m.estado !== "ignorado");
  const entradas = ativos.filter((m) => m.valor > 0).reduce((s, m) => s + m.valor, 0);
  const saidas = ativos.filter((m) => m.valor < 0).reduce((s, m) => s - m.valor, 0);
  return {
    total: movimentos.length, pendentes: movimentos.filter((m) => m.estado === "pendente").length,
    conciliados: movimentos.filter((m) => m.estado === "conciliado").length, ignorados: movimentos.filter((m) => m.estado === "ignorado").length,
    entradas: Math.round(entradas * 100) / 100, saidas: Math.round(saidas * 100) / 100, movimento: Math.round((entradas - saidas) * 100) / 100,
  };
}
