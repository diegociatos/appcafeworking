// ============================================================================
// Aviso de pagamento de boleto (webhook-boletos) — regra pura.
//
// O endereço do webhook é público e o banco não assina o aviso. Por isso o aviso
// só diz QUAL boleto conferir; o que vale é a situação consultada no banco.
// ============================================================================

export function patchConfirmado(
  banco: { status: string; pagoEm?: string | null },
  evento: unknown,
): Record<string, unknown> | null {
  if (banco.status !== "pago" && banco.status !== "cancelado") return null;
  const patch: Record<string, unknown> = { status: banco.status, webhook_evento: evento };
  if (banco.status === "pago") patch.paid_at = banco.pagoEm ?? new Date().toISOString();
  return patch;
}
