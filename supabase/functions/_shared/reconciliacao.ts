// ============================================================================
// Reconciliação diária com Asaas e Inter — regras puras.
//
// Por quê: a baixa de pagamento depende 100% de webhook. Se o webhook falha
// (o Asaas já pausou a fila 14 dias; no Inter nenhum boleto jamais recebeu
// evento), o financeiro fica com "vencido" o que já foi pago. Esta rotina
// pergunta ao banco e compara. Aqui só ficam as regras; leitura e escrita estão
// em reconciliacaoDb.ts.
// ============================================================================

import { STATUS_PAGAMENTO_ASAAS } from "./venda.ts";

/** Status do pagamento no Asaas → evento de webhook equivalente (para repetir pelo asaas-webhook). */
export const EVENTO_POR_STATUS_ASAAS: Record<string, string> = {
  RECEIVED: "PAYMENT_RECEIVED",
  RECEIVED_IN_CASH: "PAYMENT_RECEIVED",
  CONFIRMED: "PAYMENT_CONFIRMED",
  OVERDUE: "PAYMENT_OVERDUE",
  REFUNDED: "PAYMENT_REFUNDED",
  CHARGEBACK_REQUESTED: "PAYMENT_CHARGEBACK_REQUESTED",
};

export interface DivergenciaAsaas {
  evento: string;
  de: string;
  para: string;
}

/**
 * Compara a cobrança local com o pagamento no Asaas. null = sem divergência.
 * Só olha cobrança ainda em aberto (pendente/vencido): o que já foi baixado ou
 * cancelado localmente não é reaberto por aqui.
 */
export function divergenciaAsaas(
  local: { status: string },
  remoto: { status?: string; deleted?: boolean },
): DivergenciaAsaas | null {
  if (!["pendente", "vencido"].includes(local.status)) return null;
  const evento = remoto.deleted ? "PAYMENT_DELETED" : EVENTO_POR_STATUS_ASAAS[String(remoto.status || "").toUpperCase()];
  if (!evento) return null; // PENDING, análise de risco etc.: nada a corrigir
  const para = STATUS_PAGAMENTO_ASAAS[evento];
  if (!para || para === local.status) return null;
  return { evento, de: local.status, para };
}

export interface DivergenciaBoleto {
  de: string;
  para: "pago" | "cancelado";
}

/**
 * Boleto de banco: só corrige para "pago" ou "cancelado". "vencido" não é
 * divergência (o vencimento é calculado pela data) e "erro" do banco não apaga
 * um boleto que o sistema considera registrado.
 */
export function divergenciaBoleto(localStatus: string, bancoStatus: string): DivergenciaBoleto | null {
  if (!["emitido", "registrado", "vencido"].includes(localStatus)) return null;
  if (bancoStatus === "pago" || bancoStatus === "cancelado") return { de: localStatus, para: bancoStatus };
  return null;
}

/**
 * Fatia do dia: percorre uma lista grande em rodadas de `limite`, avançando
 * uma fatia por dia (a lista não muda no modo só-relatório, então ordenar por
 * "mais antigo atualizado" repetiria sempre as mesmas).
 */
export function fatiaDoDia<T>(lista: T[], limite: number, hoje: string): T[] {
  if (limite <= 0 || lista.length === 0) return [];
  if (lista.length <= limite) return [...lista];
  const dia = Math.floor(Date.parse(`${hoje}T00:00:00Z`) / 86_400_000);
  const inicio = (dia * limite) % lista.length;
  return Array.from({ length: limite }, (_, i) => lista[(inicio + i) % lista.length]);
}

export type ModoReconciliacao = "relatorio" | "aplicar";

/**
 * Boletos de banco corrigem por padrão: a baixa só muda o status do boleto
 * (não emite nota, não avisa cliente, não mexe no lançamento). Para voltar a só
 * relatar: secret RECONCILIA_BOLETOS=relatorio.
 */
export function modoDosBoletos(valor: string | undefined = Deno.env.get("RECONCILIA_BOLETOS")): ModoReconciliacao {
  return String(valor || "").trim().toLowerCase() === "relatorio" ? "relatorio" : "aplicar";
}

export function modoDaReconciliacao(valor: string | undefined = Deno.env.get("RECONCILIA_FINANCEIRO")): ModoReconciliacao {
  return String(valor || "").trim().toLowerCase() === "aplicar" ? "aplicar" : "relatorio";
}
