// Liga a Central de Pendências (pendencias.js, puro) ao store do app.
// Usado pela tela e pelo contador do menu. Guarda o último resultado e só
// recalcula quando muda algum dos dados de que ele depende.
import { hojeSP } from "./financeiro.js";
import { montarPendencias, aplicarTrabalho, resumoPendencias } from "./pendencias.js";

let ultimo = { deps: null, valor: null };

export function pendenciasDaUnidade(store, unidade, veFinanceiro) {
  const hoje = hojeSP();
  // O valor do contexto é recriado exatamente quando algum dado muda: a identidade dele basta.
  const deps = [unidade, veFinanceiro, hoje.chave, store];
  if (ultimo.deps && deps.length === ultimo.deps.length && deps.every((d, i) => d === ultimo.deps[i])) return ultimo.valor;

  const clientes = (store.clientes || []).filter((c) => c.unidadeId === unidade);
  const nomeCliente = (l) => l.clienteNome || clientes.find((c) => c.id === l.clienteId)?.nome || "";
  const fimDoContrato = (c) => ({ comp: store.compFimContrato(c), ano: store.anoFimContrato(c), mes: store.mesFimContrato(c) });
  const base = montarPendencias({
    lancamentos: veFinanceiro ? store.lancamentosDe(unidade) : [],
    contratos: veFinanceiro ? store.contratosDe(unidade) : [],
    leads: (store.leads || []).filter((l) => l.unidadeId === unidade),
    correspondencias: store.correspondenciasDe(unidade),
    reservas: (store.reservas || []).filter((r) => r.unidadeId === unidade),
    estoque: store.estoqueDe(unidade),
    nomeCliente, fimDoContrato,
  }, hoje);
  const todas = aplicarTrabalho(base, store.pendenciasTrabDe(unidade), hoje);
  const valor = { todas, resumo: resumoPendencias(todas), hoje };
  ultimo = { deps, valor };
  return valor;
}
