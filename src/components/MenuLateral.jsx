import { useState } from "react";
import { ChevronDown, Circle } from "lucide-react";
import { C, sans } from "../lib/theme.js";
import { itemAtivo } from "../lib/menuLateral.js";

// Menu lateral da equipe: ícone por item, grupos recolhíveis e modo recolhido
// (só ícones), nas cores do app.
const CHAVE = "cw_menu_grupos";
const lerSalvo = () => {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; }
};
// Menu grande: só o do dia a dia começa aberto; o resto abre ao clicar (ou
// quando a tela ativa está nele). Menu pequeno (recepção etc.) abre tudo.
const ABERTOS_PADRAO = new Set(["principal", "clientes", "financeiro"]);
const LIMITE_MENU_PEQUENO = 14;

function Contador({ n, ativo, pequeno }) {
  return (
    <span
      className="cw-pulse"
      style={{
        background: ativo ? "rgba(255,255,255,.25)" : C.cafe, color: "#fff", fontSize: pequeno ? 9 : 11, fontWeight: 700,
        minWidth: pequeno ? 15 : 19, height: pequeno ? 15 : 19, borderRadius: 10, padding: "0 4px", display: "grid", placeItems: "center",
        ...(pequeno ? { position: "absolute", top: -4, right: -4 } : {}),
      }}
    >
      {n}
    </span>
  );
}

export default function MenuLateral({ grupos, pageId, finTab, badgeDe, onAbrir, recolhido = false }) {
  const [salvo, setSalvo] = useState(lerSalvo);
  const total = grupos.reduce((s, g) => s + g.itens.length, 0);
  const abertoPadrao = (g) => total <= LIMITE_MENU_PEQUENO || ABERTOS_PADRAO.has(g.id);
  const alternar = (g, aberto) => {
    const novo = { ...salvo, [g.id]: !aberto };
    setSalvo(novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch { /* sem storage: vale só nesta visita */ }
  };

  return (
    <>
      {grupos.map((g, gi) => {
        const aberto = recolhido || !g.label || (salvo[g.id] ?? (abertoPadrao(g) || g.itens.some((i) => itemAtivo(i, pageId, finTab))));
        const pendentes = aberto ? 0 : g.itens.reduce((s, i) => s + (badgeDe(i) || 0), 0);
        return (
          <div key={g.id} style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: gi === 0 ? 0 : 6, alignItems: recolhido ? "center" : "stretch" }}>
            {g.label && !recolhido && (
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
            {g.label && recolhido && gi > 0 && <div aria-hidden="true" style={{ width: 28, height: 1, background: C.border2, margin: "4px 0" }} />}
            {aberto && g.itens.map((item) => {
              const ativo = itemAtivo(item, pageId, finTab);
              const badge = badgeDe(item) || 0;
              const Icone = item.icon || Circle;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`cw-nav-btn ${ativo ? "active" : ""}`}
                  aria-current={ativo ? "page" : undefined}
                  aria-label={item.label}
                  title={recolhido ? item.label : undefined}
                  onClick={() => onAbrir(item)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, padding: recolhido ? 0 : "6px 8px", borderRadius: 9,
                    width: recolhido ? 40 : "100%", height: recolhido ? 40 : undefined, justifyContent: recolhido ? "center" : undefined,
                    fontFamily: sans, fontSize: 13, fontWeight: ativo ? 600 : 500, textAlign: "left", lineHeight: 1.25,
                    background: ativo ? C.cafe : "transparent", color: ativo ? "#fff" : C.text2, transition: "all .15s", position: "relative",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 28, height: 28, flexShrink: 0, borderRadius: 7, display: "grid", placeItems: "center",
                      border: `1px solid ${ativo ? "rgba(255,255,255,.4)" : C.border2}`,
                      color: ativo ? "#fff" : C.cafe,
                    }}
                  >
                    <Icone size={15} />
                  </span>
                  {!recolhido && <span style={{ flex: 1 }}>{item.label}</span>}
                  {badge > 0 && <Contador n={badge} ativo={ativo} pequeno={recolhido} />}
                </button>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
