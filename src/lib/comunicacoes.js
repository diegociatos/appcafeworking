// ============================================================================
// comunicacoes.js — painel de e-mails e reenvio controlado (regras puras).
//
// Problema que resolve: 275 e-mails falharam (212 deles boletos novos) e o
// sistema só mostrava "Falha no envio" com o texto técnico. Aqui cada falha ganha
// uma causa em português e uma situação de reenvio:
//   reenviar         → seguro: dá para reenviar uma vez, sem duplicar
//   conferir         → depende de conferência humana (boleto já pago? venceu?)
//   ja_reenviado     → já existe envio posterior do mesmo conteúdo
//   duplicada        → há outra falha mais recente do mesmo conteúdo
//   caducou          → o momento passou (lembrete, reserva, pedido do café)
//   corrigir_cadastro→ e-mail inválido/ausente: corrigir antes
//   nao_reenvia      → cliente optou por não receber, ou o app não reenvia este tipo
// Nada aqui envia e-mail: só classifica. Quem envia é a Edge Function, e ela
// também recusa reprocessar o que já foi enviado.
// ============================================================================

export const EVENTOS_COMUNICACAO = {
  boleto_nova: "Boleto enviado", boleto_lembrete: "Lembrete de boleto", boleto_pago: "Boleto pago",
  boleto_vencido: "Boleto vencido", cobranca_nova: "Cobrança enviada", nfse_emitida: "Nota fiscal enviada",
  correspondencia: "Correspondência recebida", cafe_pedido: "Cafeteria · pedido recebido", cafe_pronto: "Cafeteria · pedido pronto",
  reserva: "Reserva confirmada", reserva_cancelada: "Reserva cancelada", convite_acesso: "Convite de acesso",
  assinatura_ativa: "Plano ativado", renovacao_anual: "Aviso de renovação", cancelamento_confirmado: "Cancelamento",
  documentos_aprovados: "Documentos aprovados", documentos_reprovados: "Documentos reprovados",
};

/** Avisos que a equipe pode reprocessar pelo app (espelha EVENTOS_EQUIPE da função enviar-email). */
export const REENVIAVEIS_PELO_APP = new Set([
  "boleto_nova", "boleto_lembrete", "boleto_pago", "boleto_vencido", "cobranca_nova", "nfse_emitida",
  "correspondencia", "cafe_pedido", "cafe_pronto", "reserva",
]);
/** Avisos que perdem o sentido com o tempo: não se reenvia. */
const CADUCAM = new Set(["boleto_lembrete", "boleto_vencido", "boleto_pago", "reserva", "reserva_cancelada", "cafe_pedido", "cafe_pronto"]);

const norm = (s) => String(s || "").trim().toLowerCase();

/** Texto técnico do erro → causa em português + o que fazer. */
export function classificarErroEmail(erro, status) {
  const t = String(erro || "");
  if (status === "cancelado" || /optou por n[aã]o receber/i.test(t)) {
    return { causa: "opt_out", titulo: "Cliente optou por não receber", explicacao: "O cliente desligou este tipo de aviso.", acao: "Nada a fazer.", reenviavel: false };
  }
  if (/AADSTS\d+|refresh token|invalid_grant|token.*(revog|expir)/i.test(t)) {
    return { causa: "token_ms365", titulo: "Conexão do e-mail Microsoft 365 vencida", explicacao: "A conta de e-mail da empresa perdeu a autorização na hora do envio. Não é problema do cliente.", acao: "Confirmar que a conta está conectada em Configurações e então reenviar.", reenviavel: true };
  }
  if (/sem e-?mail|destinat[aá]rio sem|invalid.*(address|e-?mail)|mailbox|n[aã]o existe|recipient/i.test(t)) {
    return { causa: "destinatario", titulo: "E-mail do cliente inválido ou ausente", explicacao: "O provedor recusou o endereço.", acao: "Corrigir o e-mail no cadastro do cliente antes de reenviar.", reenviavel: false };
  }
  if (/429|rate.?limit|too many/i.test(t)) {
    return { causa: "limite", titulo: "Limite de envios do provedor", explicacao: "Muitos envios em pouco tempo.", acao: "Reenviar aos poucos.", reenviavel: true };
  }
  if (/\b5\d\d\b|timeout|unavailable|indispon|conex|network/i.test(t)) {
    return { causa: "provedor", titulo: "Provedor de e-mail indisponível", explicacao: "Falha temporária do serviço de e-mail.", acao: "Reenviar.", reenviavel: true };
  }
  return { causa: "outro", titulo: "Erro não identificado", explicacao: t ? "O provedor devolveu uma mensagem que o sistema não reconhece." : "Sem detalhe do provedor.", acao: "Conferir o texto do erro antes de reenviar.", reenviavel: true };
}

/** Identifica o conteúdo do aviso (para saber se é o mesmo e-mail), além de evento e destinatário. */
export function chaveDoConteudo(n) {
  const d = n?.dados || {};
  return String(d.linhaDigitavel || d.boletoId || d.cobrancaId || d.numero || d.reserva_id || d.notaNumero || "");
}
export const chaveDoEnvio = (n) => `${n?.evento}|${norm(n?.destinatario)}|${chaveDoConteudo(n)}`;

const dataBR = (s) => { const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : null; };
const dataISO = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? +m[1] * 10000 + +m[2] * 100 + +m[3] : null; };
const vencimentoDoAviso = (n) => dataBR(n?.dados?.vencimento) ?? dataISO(n?.dados?.vencimento);

/**
 * Situação de reenvio de cada falha.
 *  notificacoes: linhas de `notificacoes` (qualquer status; precisa incluir os enviados para achar reenvio posterior)
 *  opts.hoje: { chave: 20261230 } · opts.boletoAberto(n): true | false | undefined (não sei)
 * → [{ n, causa, situacao, motivo }] só das linhas com status "erro" (ou cancelado por opt-out)
 */
export function analisarFalhas(notificacoes = [], { hoje, boletoAberto } = {}) {
  const enviadosPorChave = new Map();
  for (const n of notificacoes) {
    if (n.status !== "enviado") continue;
    const k = chaveDoEnvio(n);
    const lista = enviadosPorChave.get(k) || [];
    lista.push(n);
    enviadosPorChave.set(k, lista);
  }
  const falhas = notificacoes.filter((n) => n.status === "erro" || n.status === "cancelado");
  // a falha mais recente de cada conteúdo é a candidata; as anteriores são duplicadas
  const maisRecente = new Map();
  for (const n of falhas.filter((x) => x.status === "erro")) {
    const k = chaveDoEnvio(n);
    const atual = maisRecente.get(k);
    if (!atual || String(n.created_at) > String(atual.created_at)) maisRecente.set(k, n);
  }

  return falhas.map((n) => {
    const c = classificarErroEmail(n.erro, n.status);
    const r = (situacao, motivo) => ({ n, causa: c, situacao, motivo });
    if (n.status === "cancelado" || c.causa === "opt_out") return r("nao_reenvia", "O cliente optou por não receber este aviso.");
    if (n.evento === "convite_acesso") return r("nao_reenvia", "Reenvie o convite pela tela do cliente (Clientes → acesso).");
    if (!REENVIAVEIS_PELO_APP.has(n.evento)) return r("nao_reenvia", "O app não reenvia este tipo de aviso. Avise o cliente por outro canal, se ainda for necessário.");
    const posterior = (enviadosPorChave.get(chaveDoEnvio(n)) || []).some((s) => String(s.created_at) > String(n.created_at));
    if (posterior) return r("ja_reenviado", "O cliente já recebeu este aviso depois da falha.");
    if (maisRecente.get(chaveDoEnvio(n))?.id !== n.id) return r("duplicada", "Há outra falha mais recente do mesmo aviso; só ela entra no reenvio.");
    if (CADUCAM.has(n.evento)) return r("caducou", "Este aviso perde o sentido com o tempo (lembrete, reserva ou pedido). Não reenviar.");
    if (c.causa === "destinatario") return r("corrigir_cadastro", "Corrija o e-mail no cadastro do cliente antes de reenviar.");
    if (!n.destinatario) return r("corrigir_cadastro", "O cliente está sem e-mail no cadastro.");

    if (n.evento === "boleto_nova" || n.evento === "cobranca_nova") {
      const aberto = boletoAberto ? boletoAberto(n) : undefined;
      if (aberto === false) return r("caducou", "O boleto já foi pago ou cancelado. Não reenviar.");
      const venc = vencimentoDoAviso(n);
      if (aberto === undefined) return r("conferir", "Confira se o boleto ainda está em aberto antes de reenviar.");
      if (venc != null && hoje?.chave != null && venc < hoje.chave) return r("conferir", "O boleto já venceu e segue em aberto: avalie cobrar pela régua de inadimplência em vez de reenviar o aviso de boleto novo.");
    }
    return r("reenviar", c.causa === "token_ms365" ? "Falha da conexão de e-mail, já corrigida: seguro reenviar uma vez." : "Seguro reenviar uma vez.");
  });
}

/** Contagens do painel. */
export function resumoComunicacoes(notificacoes = [], analises = analisarFalhas(notificacoes)) {
  const porSituacao = {};
  const porCausa = {};
  for (const a of analises) {
    porSituacao[a.situacao] = (porSituacao[a.situacao] || 0) + 1;
    porCausa[a.causa.causa] = porCausa[a.causa.causa] || { titulo: a.causa.titulo, n: 0 };
    porCausa[a.causa.causa].n += 1;
  }
  return {
    total: notificacoes.length,
    enviados: notificacoes.filter((n) => n.status === "enviado").length,
    abertos: notificacoes.filter((n) => n.opened_at).length,
    confirmados: notificacoes.filter((n) => n.confirmed_at).length,
    falhas: analises.filter((a) => a.n.status === "erro").length,
    reenviaveis: porSituacao.reenviar || 0,
    porSituacao,
    porCausa: Object.entries(porCausa).map(([causa, v]) => ({ causa, ...v })).sort((a, b) => b.n - a.n),
  };
}

export const ROTULO_SITUACAO = {
  reenviar: "Pronto para reenviar", conferir: "Conferir antes", ja_reenviado: "Já reenviado", duplicada: "Falha repetida",
  caducou: "Não reenviar", corrigir_cadastro: "Corrigir cadastro", nao_reenvia: "Não reenvia pelo app",
};
