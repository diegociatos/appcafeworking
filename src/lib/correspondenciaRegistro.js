// Registro de quem recebeu e de quem retirou a correspondência (auditoria 30/12, seção 14).
// Puro (tests/correspondenciaRegistro.test.js). Os campos ficam no documento da correspondência.

const limpa = (s, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Campos a gravar ao receber: o colaborador logado que registrou. */
export const dadosDeRecebimento = (colaborador) => ({ recebidoPor: limpa(colaborador) });

/**
 * Campos a gravar ao confirmar a retirada.
 * retiradoPor = quem levou (obrigatório: pode ser o cliente, um funcionário ou um portador);
 * retiradaRegistradaPor = colaborador que entregou e registrou.
 */
export function dadosDeRetirada({ retiradoPor, colaborador, agora }) {
  const quem = limpa(retiradoPor);
  if (!quem) throw new Error("Informe quem retirou a correspondência.");
  return { status: "retirada", retiradaEm: String(agora), retiradoPor: quem, retiradaRegistradaPor: limpa(colaborador) };
}

/** Linhas do histórico para o cartão (recebimento, notificação, retirada), na ordem em que acontecem. */
export function historicoDaCorrespondencia(c, fmtDataHora) {
  const f = (v) => (v ? fmtDataHora(v) : "");
  const linhas = [];
  if (c.recebidoEm || c.recebidoPor) linhas.push(`Recebida${f(c.recebidoEm) ? ` em ${f(c.recebidoEm)}` : ""}${c.recebidoPor ? ` · registrada por ${c.recebidoPor}` : ""}`);
  if (c.notificadoEm) linhas.push(`Cliente notificado em ${f(c.notificadoEm)}`);
  if (c.retiradaEm) linhas.push(`Retirada em ${f(c.retiradaEm)}${c.retiradoPor ? ` por ${c.retiradoPor}` : ""}${c.retiradaRegistradaPor ? ` · entregue por ${c.retiradaRegistradaPor}` : ""}`);
  return linhas;
}
