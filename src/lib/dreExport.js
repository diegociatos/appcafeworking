// Linhas do DRE para exportar em CSV (auditoria 30/12, seção 18). Puro: recebe o resultado de calcDRE.
//
// Visão vertical (mês/trimestre/ano): uma linha por conta, com nível (0 seção/resultado, 1 categoria,
// 2 subcategoria). Visão mensal: uma linha por conta e uma coluna por mês, mais o total.
// Sinal como na tela: seções de dedução saem negativas; investimentos e movimentação, como vieram.

const SECOES = [
  { key: "receita_bruta", titulo: "Receita Operacional Bruta", sinal: 1 },
  { key: "tributos", titulo: "(−) Tributos", sinal: -1, depois: ["recLiq", "= Receita Líquida"] },
  { key: "custo_direto", titulo: "(−) Custo Direto", sinal: -1, depois: ["lucroBruto", "= Lucro Bruto"] },
  { key: "despesa_operacional", titulo: "(−) Despesas Operacionais", sinal: -1, depois: ["lucroLiq", "= Lucro Líquido"] },
  { key: "investimentos", titulo: "Investimentos/Dividendos (não afeta o resultado)", sinal: 1 },
  { key: "movimentacao", titulo: "Conta Movimentação (não afeta o resultado)", sinal: 1 },
];

const arred = (n) => Math.round((Number(n) || 0) * 100) / 100;
const absOuValor = (v, sinal) => arred(sinal < 0 ? -Math.abs(v) : v);

export function linhasVerticalDre(dre) {
  const out = [];
  for (const s of SECOES) {
    const bloco = dre.sec[s.key];
    out.push({ nivel: 0, conta: s.titulo, valor: absOuValor(bloco.total, s.sinal) });
    const cats = Object.entries(bloco.cats).sort((a, b) => Math.abs(b[1].total) - Math.abs(a[1].total));
    for (const [nome, cg] of cats) {
      out.push({ nivel: 1, conta: nome, valor: absOuValor(cg.total, s.sinal) });
      for (const [sub, v] of Object.entries(cg.subs).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))) {
        out.push({ nivel: 2, conta: sub, valor: absOuValor(v, s.sinal) });
      }
    }
    if (s.depois) out.push({ nivel: 0, conta: s.depois[1], valor: arred(dre[s.depois[0]]) });
  }
  const margem = dre.rb > 0 ? arred((dre.lucroLiq / dre.rb) * 100) : 0;
  out.push({ nivel: 0, conta: "Margem líquida (%)", valor: margem });
  return out;
}

const LINHAS_MENSAL = [
  ["Receita Operacional Bruta", (d) => d.rb],
  ["(−) Tributos", (d) => -d.trib],
  ["= Receita Líquida", (d) => d.recLiq],
  ["(−) Custo Direto", (d) => -d.cd],
  ["= Lucro Bruto", (d) => d.lucroBruto],
  ["(−) Despesas Operacionais", (d) => -d.dop],
  ["= Lucro Líquido", (d) => d.lucroLiq],
  ["Investimentos/Dividendos", (d) => d.inv],
  ["Conta Movimentação", (d) => d.mov],
];

/** `meses`: 12 resultados de calcDRE (jan..dez); `total`: o calcDRE do ano. */
export function linhasMensalDre(meses, total) {
  return LINHAS_MENSAL.map(([conta, get]) => ({ conta, meses: meses.map((d) => arred(get(d))), total: arred(get(total)) }));
}
