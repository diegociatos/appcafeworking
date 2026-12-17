import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { C, sans } from "../lib/theme.js";
import { itemAtivo } from "../lib/menuLateral.js";

// Menu lateral da equipe: sigla de duas letras e grupos recolhíveis, nas cores do app.
const CHAVE = "cw_menu_grupos";
const lerSalvo = () => {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; }
};
// Com o Financeiro no menu, o que é do dia a dia dele abre; o resto começa fechado.
const ABERTOS_COM_FINANCEIRO = new Set(["principal", "recebimentos", "pagamentos", "notas"]);

function Contador({ n, ativo }) {
  return (
    <span
      className="cw-pulse"
      style={{
        background: ativo ? "rgba(255,255,255,.25)" : C.cafe, color: "#fff", fontSize: 11, fontWeight: 700,
        minWidth: 19, height: 19, borderRadius: 10, padding: "0 5px", display: "grid", placeItems: "center",
      }}
    >
      {n}
    </span>
  );
}

export default function MenuLateral({ grupos, pageId, finTab, badgeDe, onAbrir }) {
  const [salvo, setSalvo] = useState(lerSalvo);
  const temFinanceiro = grupos.some((g) => g.itens.some((i) => i.finTab));
  const abertoPadrao = (g) => !temFinanceiro || ABERTOS_COM_FINANCEIRO.has(g.id);
  const alternar = (g, aberto) => {
    const novo = { ...salvo, [g.id]: !aberto };
    setSalvo(novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch { /* sem storage: vale só nesta visita */ }
  };

  return (
    <>
      {grupos.map((g, gi) => {
        const aberto = !g.label || (salvo[g.id] ?? (abertoPadrao(g) || g.itens.some((i) => itemAtivo(i, pageId, finTab))));
        const pendentes = aberto ? 0 : g.itens.reduce((s, i) => s + (badgeDe(i) || 0), 0);
        return (
          <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: gi === 0 ? 0 : 6 }}>
            {g.label && (
              <button
                type="button"
                className="cw-nav-btn"
                aria-expanded={aberto}
                onClick={() => alternar(g, aberto)}
                style={{
                  display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 10px 6px", borderRadius: 8,
                  fontFamily: sans, fontSize: 10, fontWeight: 700, color: C.text3, letterSpacing: 1, textAlign: "left",
                }}
              >
                <span style={{ flex: 1 }}>{g.label.toUpperCase()}</span>
                {pendentes > 0 && <Contador n={pendentes} />}
                <ChevronDown size={14} style={{ transform: aberto ? "none" : "rotate(-90deg)", transition: "transform .15s", opacity: 0.7 }} />
              </button>
            )}
            {aberto && g.itens.map((item) => {
              const ativo = itemAtivo(item, pageId, finTab);
              const badge = badgeDe(item) || 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`cw-nav-btn ${ativo ? "active" : ""}`}
                  aria-current={ativo ? "page" : undefined}
                  onClick={() => onAbrir(item)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "6px 8px", borderRadius: 9,
                    fontFamily: sans, fontSize: 13, fontWeight: ativo ? 600 : 500, textAlign: "left", lineHeight: 1.25,
                    background: ativo ? C.cafe : "transparent", color: ativo ? "#fff" : C.text2, transition: "all .15s",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 28, height: 28, flexShrink: 0, borderRadius: 7, display: "grid", placeItems: "center",
                      fontSize: 9.5, fontWeight: 700, letterSpacing: 0.4,
                      border: `1px solid ${ativo ? "rgba(255,255,255,.4)" : C.border2}`,
                      color: ativo ? "#fff" : C.cafe,
                    }}
                  >
                    {item.sigla}
                  </span>
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {badge > 0 && <Contador n={badge} ativo={ativo} />}
                </button>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
