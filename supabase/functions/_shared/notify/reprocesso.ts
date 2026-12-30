// ============================================================================
// Reprocessar uma notificação já registrada (modo { notificacao_id } do
// enviar-email) sem duplicar e-mail.
//
// Antes a função reenviava QUALQUER linha, inclusive as já enviadas: um duplo
// clique, ou uma segunda pessoa reenviando a mesma falha, mandava o e-mail duas
// vezes ao cliente. Agora:
//   enviado / cancelado → recusa (já foi entregue, ou o cliente optou por não receber)
//   erro                → "reservar": a função troca erro → fila numa única
//                         atualização condicional; quem não conseguir reservar desiste
//   fila                → processar (fluxo da fila de saída, como antes)
// ============================================================================

export type DecisaoReprocesso = { acao: "processar" | "reservar" | "recusar"; motivo?: string };

export function decidirReprocesso(status: string | null | undefined): DecisaoReprocesso {
  switch (status) {
    case "enviado":
      return { acao: "recusar", motivo: "Este aviso já foi enviado." };
    case "cancelado":
      return { acao: "recusar", motivo: "O cliente optou por não receber este aviso." };
    case "erro":
      return { acao: "reservar" };
    default:
      return { acao: "processar" };
  }
}
