// ============================================================================
// Ações manuais do financeiro sobre uma cobrança do Asaas — regras puras.
// (A chamada ao Asaas e a gravação estão em cobranca-acoes/index.ts.)
// ============================================================================

import { emailValido } from "./venda.ts";

export type AcaoCobranca = "reenviar" | "cancelar" | "baixa_manual";
export const ACOES_COBRANCA: readonly AcaoCobranca[] = ["reenviar", "cancelar", "baixa_manual"];

export interface CobrancaAcionavel {
  id: string;
  status: string;
  valor: number | string;
  cliente_email?: string | null;
  asaas_payment_id?: string | null;
  tipo?: string | null;
}

export type Plano =
  | { ok: true; acao: "reenviar"; email: string }
  | { ok: true; acao: "cancelar" }
  | { ok: true; acao: "baixa_manual"; dataPagamento: string; valor: number }
  | { ok: false; status: number; erro: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Decide se a ação é permitida e com quais dados. `hoje` é a data de Brasília (YYYY-MM-DD). */
export function planejarAcao(
  acaoPedida: unknown,
  cob: CobrancaAcionavel | null,
  body: { email?: unknown; data_pagamento?: unknown; valor?: unknown },
  hoje: string,
): Plano {
  if (!ACOES_COBRANCA.includes(acaoPedida as AcaoCobranca)) return { ok: false, status: 400, erro: "Ação inválida." };
  const acao = acaoPedida as AcaoCobranca;
  if (!cob) return { ok: false, status: 404, erro: "Cobrança não encontrada." };
  if (!["pendente", "vencido"].includes(cob.status)) {
    return { ok: false, status: 409, erro: `Esta cobrança já está ${cob.status}; só cobranças pendentes ou vencidas aceitam esta ação.` };
  }

  if (acao === "reenviar") {
    const email = String(body.email || cob.cliente_email || "").trim().toLowerCase();
    if (!emailValido(email)) return { ok: false, status: 400, erro: "Informe um e-mail válido para reenviar a cobrança." };
    return { ok: true, acao, email };
  }

  // cancelar e baixar mexem no Asaas: sem o id do pagamento não há o que alterar lá
  if (!cob.asaas_payment_id) return { ok: false, status: 412, erro: "Esta cobrança não tem pagamento no Asaas." };

  if (acao === "cancelar") return { ok: true, acao };

  if (cob.tipo === "CREDIT_CARD") {
    return { ok: false, status: 412, erro: "Cobrança de cartão não aceita baixa manual: o Asaas confirma o pagamento sozinho." };
  }
  const data = String(body.data_pagamento || hoje);
  const real = ISO.test(data) && new Date(`${data}T12:00:00Z`).toISOString().slice(0, 10) === data; // 31/02 não existe
  if (!real) return { ok: false, status: 400, erro: "Data do recebimento inválida." };
  if (data > hoje) return { ok: false, status: 400, erro: "A data do recebimento não pode ser no futuro." };
  const valor = body.valor === undefined || body.valor === null || body.valor === "" ? Number(cob.valor) : Number(body.valor);
  if (!(valor > 0)) return { ok: false, status: 400, erro: "Valor recebido inválido." };
  return { ok: true, acao, dataPagamento: data, valor: Math.round(valor * 100) / 100 };
}
