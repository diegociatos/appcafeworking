// ============================================================================
// Ordenação e paginação de tabelas (auditoria 30/12, seção 18). Puro e sem React.
//
//   ordenar(linhas, coluna, direcao, colunas): ordenação estável; texto sem acento
//     e com números "naturais" (Sala 2 antes de Sala 10), número e data pelo valor.
//     Vazio vai sempre para o fim, nas duas direções.
//   paginar(linhas, pagina, tamanho): fatia + total de páginas, com a página
//     corrigida quando a lista encolhe (filtro novo, item removido).
// ============================================================================

export const TAMANHOS_PAGINA = [25, 50, 100];

const colador = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
const vazio = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));

function comparar(a, b, tipo) {
  if (tipo === "numero") return Number(a) - Number(b);
  if (tipo === "data") return String(a).localeCompare(String(b)); // ISO (AAAA-MM-DD...) ordena como texto
  return colador.compare(String(a), String(b));
}

/**
 * `colunas`: { [id]: { valor: (linha) => any, tipo?: "texto" | "numero" | "data" } }
 * `direcao`: "asc" | "desc". Sem coluna conhecida, devolve a lista como veio.
 */
export function ordenar(linhas = [], coluna, direcao = "asc", colunas = {}) {
  const def = colunas[coluna];
  if (!def) return linhas;
  const sinal = direcao === "desc" ? -1 : 1;
  return linhas
    .map((l, i) => ({ l, i, v: def.valor(l) }))
    .sort((x, y) => {
      const vx = vazio(x.v), vy = vazio(y.v);
      if (vx || vy) return vx && vy ? x.i - y.i : vx ? 1 : -1; // vazio sempre no fim
      return comparar(x.v, y.v, def.tipo) * sinal || x.i - y.i;
    })
    .map((x) => x.l);
}

/** Próximo estado ao clicar no cabeçalho: nova coluna começa crescente; a mesma alterna. */
export function proximaOrdem(atual, coluna) {
  if (!atual || atual.coluna !== coluna) return { coluna, direcao: "asc" };
  return { coluna, direcao: atual.direcao === "asc" ? "desc" : "asc" };
}

/** `pagina` começa em 1. */
export function paginar(linhas = [], pagina = 1, tamanho = 25) {
  const t = Math.max(1, Math.floor(tamanho) || 25);
  const total = linhas.length;
  const paginas = Math.max(1, Math.ceil(total / t));
  const atual = Math.min(Math.max(1, Math.floor(pagina) || 1), paginas);
  const de = (atual - 1) * t;
  return { itens: linhas.slice(de, de + t), pagina: atual, paginas, total, de: total ? de + 1 : 0, ate: Math.min(de + t, total) };
}
