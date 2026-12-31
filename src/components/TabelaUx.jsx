import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { C } from "../lib/theme.js";
import { proximaOrdem, TAMANHOS_PAGINA } from "../lib/tabela.js";

// Peças comuns das tabelas: cabeçalho que ordena ao clicar e rodapé de paginação.
// A lógica está em lib/tabela.js; aqui é só apresentação e acessibilidade.

const thBase = { textAlign: "left", padding: "10px 12px", fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.6, whiteSpace: "nowrap" };

/** Cabeçalho de coluna. Com `id`, clicar ordena (aria-sort para leitor de tela). */
export function Th({ id, ordem, onOrdem, children, align, style }) {
  const ativo = id && ordem?.coluna === id;
  const Icone = !ativo ? ChevronsUpDown : ordem.direcao === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={ativo ? (ordem.direcao === "asc" ? "ascending" : "descending") : id ? "none" : undefined}
      style={{ ...thBase, textAlign: align || "left", ...style }}
    >
      {id ? (
        <button
          type="button"
          className="cw-btn"
          onClick={() => onOrdem(proximaOrdem(ordem, id))}
          title="Ordenar por esta coluna"
          style={{ display: "inline-flex", alignItems: "center", gap: 4, font: "inherit", letterSpacing: "inherit", color: ativo ? C.cafe : C.text3, padding: 0, fontWeight: 700 }}
        >
          {children}
          <Icone size={12} aria-hidden="true" style={{ opacity: ativo ? 1 : 0.5 }} />
        </button>
      ) : children}
    </th>
  );
}

/** Rodapé: "26–50 de 60", página anterior/próxima e tamanho da página. `p` vem de paginar(). */
export function Paginacao({ p, onPagina, tamanho, onTamanho, rotulo = "registros" }) {
  if (p.total <= TAMANHOS_PAGINA[0] && tamanho === TAMANHOS_PAGINA[0]) {
    return <div style={{ fontSize: 11.5, color: C.text4, padding: "8px 12px" }}>{p.total} {rotulo}</div>;
  }
  const botao = (desabilitado) => ({ padding: 6, display: "inline-flex", borderRadius: 7, opacity: desabilitado ? 0.35 : 1, color: C.cafe });
  return (
    <nav aria-label="Paginação" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 12px", borderTop: `1px solid ${C.border2}`, fontSize: 12, color: C.text3 }}>
      <span aria-live="polite">{p.de}–{p.ate} de {p.total} {rotulo}</span>
      <span style={{ flex: 1 }} />
      <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        Por página
        <select value={tamanho} onChange={(e) => onTamanho(Number(e.target.value))} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "3px 6px", background: "#fff", color: C.text2 }}>
          {TAMANHOS_PAGINA.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <button type="button" className="cw-btn" aria-label="Página anterior" disabled={p.pagina <= 1} onClick={() => onPagina(p.pagina - 1)} style={botao(p.pagina <= 1)}><ChevronLeft size={16} /></button>
      <span>Página {p.pagina} de {p.paginas}</span>
      <button type="button" className="cw-btn" aria-label="Próxima página" disabled={p.pagina >= p.paginas} onClick={() => onPagina(p.pagina + 1)} style={botao(p.pagina >= p.paginas)}><ChevronRight size={16} /></button>
    </nav>
  );
}
