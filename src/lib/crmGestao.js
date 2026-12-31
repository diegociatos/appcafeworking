// ============================================================================
// crmGestao.js — gestão comercial do CRM (auditoria 30/12, seção 12).
// Puro e sem React (tests/crmGestao.test.js). Os leads moram em app_state (documento flexível),
// então os campos novos (servico, proposta, perdido, datas de contato) não exigem migration.
//
// Situação: ganho = etapa "fechado"; perdido = lead.perdido; o resto é aberto.
// Datas são "aaaa-mm-dd" (dia de Brasília) ou ISO; comparação por dia.
// ============================================================================

export const SERVICOS = [
  { id: "endereco_fiscal", label: "Endereço Fiscal" },
  { id: "coworking", label: "Coworking / Estação" },
  { id: "sala_privativa", label: "Sala Privativa" },
  { id: "sala_reuniao", label: "Sala de Reunião / Auditório" },
  { id: "outro", label: "Outros" },
];
export const rotuloServico = (id) => SERVICOS.find((s) => s.id === id)?.label || "Outros";

export const MOTIVOS_PERDA = ["Preço", "Escolheu um concorrente", "Sem retorno do cliente", "Não precisa mais", "Localização", "Prazo ou disponibilidade", "Outro motivo"];

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Serviço de interesse: o campo `servico` se houver; senão deduz do texto livre de `interesse`. */
export function servicoDoLead(l) {
  if (l?.servico && SERVICOS.some((s) => s.id === l.servico)) return l.servico;
  const t = semAcento(l?.interesse);
  if (/endereco|fiscal/.test(t)) return "endereco_fiscal";
  if (/privativ/.test(t)) return "sala_privativa";
  if (/reuniao|auditorio|evento/.test(t)) return "sala_reuniao";
  if (/cowork|compartilh|estacao|day ?pass|diaria/.test(t)) return "coworking";
  return "outro";
}

export const situacaoDoLead = (l) => (l?.perdido ? "perdido" : l?.etapa === "fechado" ? "ganho" : "aberto");

const dia = (v) => String(v || "").slice(0, 10);
export function diasEntre(deISO, ateISO) {
  const a = Date.parse(`${dia(deISO)}T12:00:00Z`);
  const b = Date.parse(`${dia(ateISO)}T12:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

/** Último contato conhecido: registrado → primeiro contato → criação. Lead antigo sem data devolve null. */
export const ultimoContatoDe = (l) => dia(l?.ultimoContatoEm || l?.primeiroContatoEm || l?.criadoEm) || null;

export function registrarContato(l, agora) {
  const quando = String(agora);
  return { ...l, ultimoContatoEm: quando, primeiroContatoEm: l.primeiroContatoEm || quando };
}
export const marcarPerdido = (l, motivo, agora) => ({ ...l, perdido: { motivo: String(motivo || "Outro motivo"), em: String(agora) } });
export function reabrirLead(l) { const { perdido: _p, ...resto } = l; return resto; }

/**
 * Alertas dos leads em aberto. `comResponsavel`: Set com os ids de leads que já têm atendimento assumido.
 * Cada item: { lead, dias? }. Um lead pode aparecer em mais de um alerta (de propósito: cada um pede uma ação).
 */
export function alertasDeLeads(leads = [], { hoje, comResponsavel = new Set(), diasSemContato = 3, diasAvisoProposta = 3 } = {}) {
  const r = { semResponsavel: [], semContato: [], propostaVencendo: [], propostaVencida: [], retornoAtrasado: [] };
  for (const l of leads) {
    if (situacaoDoLead(l) !== "aberto") continue;
    if (!comResponsavel.has(l.id)) r.semResponsavel.push({ lead: l });
    const ult = ultimoContatoDe(l);
    const parado = ult ? diasEntre(ult, hoje) : null;
    if (parado != null && parado >= diasSemContato) r.semContato.push({ lead: l, dias: parado });
    if (l.propostaValidade) {
      const falta = diasEntre(hoje, l.propostaValidade);
      if (falta != null && falta < 0) r.propostaVencida.push({ lead: l, dias: -falta });
      else if (falta != null && falta <= diasAvisoProposta) r.propostaVencendo.push({ lead: l, dias: falta });
    }
    if (l.proximoContato && dia(l.proximoContato) < dia(hoje)) r.retornoAtrasado.push({ lead: l, dias: diasEntre(l.proximoContato, hoje) });
  }
  r.total = r.semResponsavel.length + r.semContato.length + r.propostaVencendo.length + r.propostaVencida.length + r.retornoAtrasado.length;
  return r;
}

export const AGRUPAMENTOS = [
  { id: "servico", label: "Serviço" },
  { id: "responsavel", label: "Responsável" },
  { id: "origem", label: "Origem" },
];

/**
 * Desempenho comercial por serviço, responsável ou origem.
 * conversaoPct = ganhos / total de leads do grupo (mesma conta do cartão "Taxa de conversão").
 * `responsavelDe(lead)` devolve o nome de quem atende (ou vazio → "Sem responsável").
 */
export function desempenhoComercial(leads = [], { agrupar = "servico", responsavelDe = () => "" } = {}) {
  const chaveDe = (l) => agrupar === "servico" ? rotuloServico(servicoDoLead(l)) : agrupar === "responsavel" ? (responsavelDe(l) || "Sem responsável") : (l.origem || "Sem origem");
  const m = new Map();
  for (const l of leads) {
    const k = chaveDe(l);
    const g = m.get(k) || { chave: k, total: 0, ganhos: 0, perdidos: 0, abertos: 0, valorGanho: 0, pipeline: 0 };
    g.total += 1;
    const s = situacaoDoLead(l);
    if (s === "ganho") { g.ganhos += 1; g.valorGanho += Number(l.valor) || 0; }
    else if (s === "perdido") g.perdidos += 1;
    else { g.abertos += 1; g.pipeline += ((Number(l.valor) || 0) * (Number(l.prob) || 0)) / 100; }
    m.set(k, g);
  }
  return [...m.values()]
    .map((g) => ({ ...g, conversaoPct: g.total ? Math.round((g.ganhos / g.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave, "pt-BR"));
}

/** Motivos de perda com contagem, do mais frequente para o menos. */
export function motivosDePerda(leads = []) {
  const m = new Map();
  for (const l of leads) if (l.perdido) m.set(l.perdido.motivo, (m.get(l.perdido.motivo) || 0) + 1);
  return [...m.entries()].map(([motivo, n]) => ({ motivo, n })).sort((a, b) => b.n - a.n);
}
