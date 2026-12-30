// ============================================================================
// exportarTabela.js — exportação simples de tabela para Excel (CSV com BOM).
// csvDe é puro (tests/exportarTabela.test.js); baixarCSV usa o navegador.
// Separador ";" e vírgula decimal: abre direto no Excel em português.
// ============================================================================

const escapa = (v) => {
  const s = v == null ? "" : String(v);
  // Neutraliza fórmula (=, +, -, @) que o Excel executaria ao abrir; número negativo legítimo passa.
  const seguro = /^[=+@]/.test(s) || (/^-/.test(s) && !/^-\d[\d.,]*$/.test(s)) ? `'${s}` : s;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};

const numeroBR = (n) => (Number.isFinite(n) ? n.toFixed(2).replace(".", ",") : "");

/**
 * colunas: [{ titulo, valor: (linha) => string|number|null, tipo?: "dinheiro" }]
 * Dinheiro sai como número com vírgula (soma no Excel), não como "R$ 1.234,00".
 */
export function csvDe(colunas, linhas = []) {
  const cab = colunas.map((c) => escapa(c.titulo)).join(";");
  const corpo = linhas.map((l) => colunas.map((c) => {
    const v = c.valor(l);
    return escapa(c.tipo === "dinheiro" && v != null && v !== "" ? numeroBR(Number(v)) : v);
  }).join(";"));
  return `\uFEFF${[cab, ...corpo].join("\r\n")}`;
}

export function baixarCSV(nomeArquivo, colunas, linhas) {
  const blob = new Blob([csvDe(colunas, linhas)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivo.endsWith(".csv") ? nomeArquivo : `${nomeArquivo}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export const hojeArquivo = () => new Date().toISOString().slice(0, 10);
