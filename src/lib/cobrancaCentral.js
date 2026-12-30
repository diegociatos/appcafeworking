// ============================================================================
// cobrancaCentral.js — Central de Cobranças unificada.
//
// A cobrança estava espalhada em cinco telas do menu (Central, Inadimplência,
// Boletos, Cobranças cartão/PIX, Recebimentos online). Agora o menu tem UMA
// entrada, "Central de Cobranças", e as cinco telas se enxergam por uma barra
// de abas (BarraCobranca). Nenhuma tela foi reescrita: os ids de página e de
// aba continuam os mesmos, então links e atalhos antigos valem.
//
// Também aqui: a regra que impede emitir cobrança de uma parcela que já existe
// criando um SEGUNDO título (acharParcelaAberta).
// ============================================================================
import { ehTeste } from "./financeiro.js";

export const ABAS_COBRANCA = [
  { id: "central", label: "Régua e Contatos", page: "financeiro", finTab: "central" },
  { id: "inadimplencia", label: "Inadimplência", page: "financeiro", finTab: "inadimplencia" },
  { id: "boletos", label: "Boletos", page: "boletos" },
  { id: "cobrancas", label: "Cartão e PIX", page: "cobrancas" },
  { id: "online", label: "Recebimentos Online", page: "financeiro", finTab: "online" },
  { id: "comunicacoes", label: "Falhas de Envio", page: "financeiro", finTab: "confirmacoes" },
];

/** Telas que passam a viver só dentro da Central (saem do menu lateral). */
export const SO_PELA_CENTRAL = {
  paginas: ["boletos", "cobrancas"],
  abas: ["inadimplencia", "online"],
};

/** Qual aba da Central corresponde a esta tela? (null se a tela não é de cobrança.) */
export function abaCobrancaDe(page, finTab) {
  const a = ABAS_COBRANCA.find((x) => x.page === page && (x.finTab ? x.finTab === finTab : true));
  return a ? a.id : null;
}

/** A tela ativa faz parte do conjunto da Central? A aba "Falhas de Envio" só aparece
 *  como atalho: a tela dela é a Central de Comunicações, que tem menu próprio. */
export const ehTelaDaCentral = (page, finTab) => ["central", "inadimplencia", "boletos", "cobrancas", "online"].includes(abaCobrancaDe(page, finTab));

const compDe = (l) => (Number(l.ano) || 0) * 12 + (Number(l.mes) || 0);
const centavos = (n) => Math.round((Number(n) || 0) * 100);

/**
 * Parcela em aberto do cliente que já pede essa cobrança: entrada prevista, do
 * mesmo cliente, mesmo valor, sem boleto nem cobrança ligados. Emitir a cobrança
 * deve LIGAR a essa parcela, não criar outro título (que duplicaria a receita).
 * Devolve as candidatas, da competência mais antiga para a mais nova.
 */
export function acharParcelaAberta(lancamentos = [], { clienteId, valor } = {}) {
  if (!clienteId || !(Number(valor) > 0)) return [];
  return lancamentos
    .filter((l) => l?.tipo === "entrada" && l.status === "previsto" && l.clienteId === clienteId
      && !l.cobrancaId && !l.boletoId && !ehTeste(l) && centavos(l.valor) === centavos(valor))
    .sort((a, b) => compDe(a) - compDe(b));
}
