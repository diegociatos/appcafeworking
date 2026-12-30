// ============================================================================
// cafeEstoque.js — baixa de estoque da cafeteria e financeiro da venda.
// Puro e sem React (tests/cafeEstoque.test.js).
//
// Regras (auditoria 30/12):
//  - A venda NUNCA é barrada por falta de estoque no sistema: o estoque pode
//    ficar negativo (o físico quase sempre está certo e o cadastro atrasado),
//    mas o negativo é sinalizado para acerto, em vez de escondido em zero.
//  - Produto com ficha técnica baixa os insumos; sem ficha, baixa o próprio nome.
// ============================================================================

/** Insumos a baixar: { nome do insumo/produto → quantidade total }. */
export function consumoDoPedido(itens = [], catalogo = [], unidadeId) {
  const consumo = {};
  for (const x of itens) {
    const prod = catalogo.find((it) => it.tipo === "produto" && it.unidadeId === unidadeId && it.nome === x.nome);
    const q = x.q || 1;
    const ficha = prod?.ficha;
    if (ficha && ficha.length) {
      for (const f of ficha) {
        if (!f.nome) continue;
        consumo[f.nome] = (consumo[f.nome] || 0) + (f.qtd || 1) * q;
      }
    } else {
      consumo[x.nome] = (consumo[x.nome] || 0) + q;
    }
  }
  return consumo;
}

/** Baixa o consumo no estoque da unidade. Pode ficar negativo (sinalizado em alertasDeEstoque). */
export function baixarEstoque(estoque = [], unidadeId, consumo = {}) {
  return estoque.map((it) => {
    if (it.unidadeId !== unidadeId || !(it.nome in consumo)) return it;
    return { ...it, quantidade: Math.round((it.quantidade - consumo[it.nome]) * 1000) / 1000 };
  });
}

/** CMV pelo custo do estoque dos insumos baixados; 0 quando nenhum insumo bate (use o fallback do item). */
export function cmvDoConsumo(estoque = [], unidadeId, consumo = {}) {
  return Object.entries(consumo).reduce((s, [nome, qtd]) => {
    const e = estoque.find((x) => x.unidadeId === unidadeId && x.nome === nome);
    return s + (e ? (Number(e.custo) || 0) * qtd : 0);
  }, 0);
}

/**
 * Alertas do estoque da unidade: negativos (acertar), abaixo do mínimo (repor) e
 * produtos vendidos sem ficha técnica e sem custo (CMV não calculado).
 */
export function alertasDeEstoque(estoque = [], unidadeId, catalogo = []) {
  const meus = estoque.filter((e) => e.unidadeId === unidadeId);
  const negativos = meus.filter((e) => Number(e.quantidade) < 0);
  const abaixoMinimo = meus.filter((e) => Number(e.quantidade) >= 0 && Number(e.quantidade) <= Number(e.estoqueMinimo || 0));
  const semCmv = catalogo.filter((p) => p.tipo === "produto" && p.unidadeId === unidadeId && p.ativo !== false && !(p.ficha && p.ficha.length) && !(Number(p.cmv) > 0) && !(Number(p.custo) > 0));
  return { negativos, abaixoMinimo, semCmv };
}
