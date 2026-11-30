// ============================================================================
// Taxa de Parceria da Rede CafeWorking — tabela PROGRESSIVA por faixa de
// faturamento mensal da unidade parceira (regime de caixa).
//
//   Parcela até R$ 6.000,00 .............. 20%
//   Parcela de R$ 6.000,01 a R$ 20.000 ... 15%
//   Parcela acima de R$ 20.000,00 ........ 13%
//
// A taxa é a SOMA das alíquotas aplicadas a cada parcela (não é alíquota única
// sobre o total). O split do Asaas retém um percentual FIXO por cobrança; no
// fechamento do mês este motor calcula a taxa progressiva devida sobre o
// recebido no mês e o ACERTO contra o que o split já reteve (valor_cafeworking).
//
//   node --test tests/taxaParceria.test.js
// ============================================================================

export const FAIXAS_TAXA_PARCERIA = [
  { ate: 6000, aliquota: 0.20 },
  { ate: 20000, aliquota: 0.15 },
  { ate: Infinity, aliquota: 0.13 },
];

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/**
 * Taxa de Parceria progressiva sobre a receita bruta recebida no mês.
 * @param {number} receita receita bruta da unidade no mês (caixa)
 * @returns {{receita:number, taxa:number, efetiva:number, faixas:Array<{ate:number,aliquota:number,base:number,valor:number}>}}
 */
export function taxaParceria(receita) {
  const r = Number(receita);
  if (!Number.isFinite(r) || r <= 0) return { receita: 0, taxa: 0, efetiva: 0, faixas: [] };
  let restante = r, piso = 0, taxa = 0;
  const faixas = [];
  for (const f of FAIXAS_TAXA_PARCERIA) {
    if (restante <= 0) break;
    const base = Math.min(restante, f.ate - piso);
    if (base > 0) {
      const valor = round2(base * f.aliquota);
      faixas.push({ ate: f.ate, aliquota: f.aliquota, base: round2(base), valor });
      taxa = round2(taxa + valor);
      restante -= base;
      piso = f.ate;
    }
  }
  return { receita: round2(r), taxa, efetiva: r > 0 ? taxa / r : 0, faixas };
}

/**
 * Acerto mensal: compara a taxa devida (progressiva) com o que o split já reteve.
 * @param {number} receita receita bruta recebida no mês (caixa)
 * @param {number} retido soma de valor_cafeworking das cobranças pagas no mês
 * @returns {{receita:number, devido:number, retido:number, acerto:number, aCreditoDoParceiro:boolean}}
 *   acerto > 0  → a CafeWorking reteve a MAIS → crédito ao parceiro
 *   acerto < 0  → reteve a MENOS → débito do parceiro (parceiro deve à CafeWorking)
 */
export function acertoParceria(receita, retido) {
  const devido = taxaParceria(receita).taxa;
  const ret = round2(Number(retido) || 0);
  const acerto = round2(ret - devido);
  return {
    receita: round2(Number(receita) || 0),
    devido,
    retido: ret,
    acerto,
    aCreditoDoParceiro: acerto > 0,
  };
}
