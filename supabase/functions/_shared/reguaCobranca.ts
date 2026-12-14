// ============================================================================
// Régua de cobrança por e-mail — regras puras (sem banco, sem rede).
//
// Dadas as cobranças em aberto, a data de hoje e o que já foi enviado, diz QUEM
// avisar, EM QUAL ETAPA e com QUAL evento. Quem lê o banco e envia é o
// reguaCobrancaDb.ts; aqui só se decide (e o teste roda sem nada).
//
// Etapas (dias em relação ao vencimento; negativo = antes de vencer):
//   d-3   lembrete: vence em 3 dias           (boleto_lembrete, opcional p/ o cliente)
//   d0    lembrete: vence hoje                (boleto_lembrete)
//   d+1   venceu ontem                        (boleto_vencido)
//   d+7   uma semana em atraso                (boleto_vencido)
//   d+15  quinze dias em atraso               (boleto_vencido) — última automática
//
// Cada etapa dispara UMA vez por cobrança e vencimento, no dia exato (os avisos
// de atraso aceitam 1 dia de tolerância, ver EtapaRegua.tolerancia). Isso evita
// rajada: ao ligar a régua, só quem está nesses dias recebe, e nenhuma cobrança
// antiga é varrida de uma vez. Depois do d+15 a cobrança passa para a Central de
// cobranças (contato humano), nada é enviado sozinho.
//
// Fica de fora: cobrança de reserva (pagamento imediato), cancelada, paga ou
// estornada, sem e-mail, sem valor ou sem vencimento.
// ============================================================================

import { diasParaVencer } from "./lembretesCobranca.ts";

export type EventoRegua = "boleto_lembrete" | "boleto_vencido";

export interface EtapaRegua {
  id: string;
  /** Dias de atraso em que a etapa dispara (negativo = antes de vencer). */
  atraso: number;
  evento: EventoRegua;
  /**
   * Dias a mais em que a etapa ainda vale se o dia exato passou sem envio. Só nos
   * avisos de atraso: o Asaas grava a cobrança vencida no dia seguinte (OVERDUE) e,
   * se isso chegar depois da rotina das 8h, a etapa seria perdida. A chave de
   * idempotência garante que não sai duas vezes. Lembrete antes de vencer não tem
   * tolerância: "vence em 3 dias" dito com 2 dias de atraso não faria sentido.
   */
  tolerancia: number;
}

export const ETAPAS_REGUA: readonly EtapaRegua[] = [
  { id: "d-3", atraso: -3, evento: "boleto_lembrete", tolerancia: 0 },
  { id: "d0", atraso: 0, evento: "boleto_lembrete", tolerancia: 0 },
  { id: "d+1", atraso: 1, evento: "boleto_vencido", tolerancia: 1 },
  { id: "d+7", atraso: 7, evento: "boleto_vencido", tolerancia: 1 },
  { id: "d+15", atraso: 15, evento: "boleto_vencido", tolerancia: 1 },
];

/** Maior atraso e maior antecedência cobertos pela régua (para a janela de busca no banco). */
export const ATRASO_MAXIMO_REGUA = Math.max(...ETAPAS_REGUA.map((e) => e.atraso + e.tolerancia));
export const ANTECEDENCIA_MAXIMA_REGUA = -Math.min(...ETAPAS_REGUA.map((e) => e.atraso));

export interface CobrancaRegua {
  id: string;
  unidade_id: string;
  cliente?: string | null;
  cliente_email?: string | null;
  valor?: number | string | null;
  vencimento?: string | null;
  status?: string | null;
  reserva_id?: string | null;
  invoice_url?: string | null;
  boleto_url?: string | null;
  descricao?: string | null;
}

export interface AvisoRegua {
  cobrancaId: string;
  unidadeId: string;
  email: string;
  cliente: string;
  valor: number;
  vencimento: string;
  etapa: string;
  evento: EventoRegua;
  /** Dias de atraso (0 = vence hoje; negativo = ainda não venceu). */
  atraso: number;
  invoiceUrl: string;
  pdfUrl: string;
  descricao: string;
  chave: string;
}

/** Idempotência: uma vez por cobrança, vencimento e etapa. */
export const chaveRegua = (cobrancaId: string, vencimento: string, etapa: string) =>
  `${cobrancaId}:${String(vencimento).slice(0, 10)}:${etapa}`;

/** A cobrança entra na régua? Em aberto, com e-mail, valor e vencimento; reserva não. */
export function elegivelParaRegua(c: CobrancaRegua): boolean {
  const status = String(c.status || "pendente");
  if (status !== "pendente" && status !== "vencido") return false;
  if (c.reserva_id) return false;
  if (!String(c.cliente_email || "").includes("@")) return false;
  if (!(Number(c.valor || 0) > 0)) return false;
  return /^\d{4}-\d{2}-\d{2}/.test(String(c.vencimento || ""));
}

/** Etapa que vale para esse atraso (dia exato ou dentro da tolerância), ou null. */
export function etapaDoDia(atraso: number): EtapaRegua | null {
  return ETAPAS_REGUA.find((e) => atraso >= e.atraso && atraso <= e.atraso + e.tolerancia) ?? null;
}

/**
 * Quais avisos saem hoje. `jaEnviados` são as chaves de chaveRegua já registradas
 * em `notificacoes`: rodar duas vezes no mesmo dia não manda dois e-mails.
 * A preferência opcional do cliente (só o lembrete) NÃO é checada aqui: quem
 * envia já respeita (notify/preferencias.ts).
 */
export function avisosDaRegua(
  cobrancas: CobrancaRegua[],
  hoje: string,
  jaEnviados: Iterable<string> = [],
): AvisoRegua[] {
  const enviados = new Set(jaEnviados);
  const lista: AvisoRegua[] = [];
  for (const c of cobrancas || []) {
    if (!elegivelParaRegua(c)) continue;
    const vencimento = String(c.vencimento).slice(0, 10);
    const atraso = -diasParaVencer(vencimento, hoje);
    const etapa = etapaDoDia(atraso);
    if (!etapa) continue;
    const chave = chaveRegua(c.id, vencimento, etapa.id);
    if (enviados.has(chave)) continue;
    lista.push({
      cobrancaId: c.id,
      unidadeId: c.unidade_id,
      email: String(c.cliente_email).trim().toLowerCase(),
      cliente: String(c.cliente || "cliente"),
      valor: Number(c.valor),
      vencimento,
      etapa: etapa.id,
      evento: etapa.evento,
      atraso,
      invoiceUrl: String(c.invoice_url || ""),
      pdfUrl: String(c.boleto_url || ""),
      descricao: String(c.descricao || ""),
      chave,
    });
  }
  return lista;
}

/** Janela de vencimento a pedir ao banco: de hoje − atraso máximo até hoje + antecedência máxima. */
export function janelaDaRegua(hoje: string): { de: string; ate: string } {
  const somar = (iso: string, dias: number) => {
    const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
    const base = new Date(Date.UTC(a, (m || 1) - 1, d || 1));
    base.setUTCDate(base.getUTCDate() + dias);
    return base.toISOString().slice(0, 10);
  };
  return { de: somar(hoje, -ATRASO_MAXIMO_REGUA), ate: somar(hoje, ANTECEDENCIA_MAXIMA_REGUA) };
}

/** Dados do template (e do registro em `notificacoes`) para um aviso. */
export function dadosDoAviso(a: AvisoRegua): Record<string, unknown> {
  return {
    valor: a.valor,
    vencimento: a.vencimento,
    cobranca_id: a.cobrancaId,
    etapa: a.etapa,
    chave: a.chave,
    diasAtraso: Math.max(0, a.atraso),
    diasParaVencer: Math.max(0, -a.atraso),
    descricao: a.descricao,
    invoiceUrl: a.invoiceUrl,
    pdfUrl: a.pdfUrl,
  };
}

/** Resumo legível de uma rodada (log e retorno da rotina). */
export function resumoDosAvisos(avisos: AvisoRegua[]): Record<string, number> {
  const porEtapa: Record<string, number> = {};
  for (const a of avisos) porEtapa[a.etapa] = (porEtapa[a.etapa] || 0) + 1;
  return porEtapa;
}
