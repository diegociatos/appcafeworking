import { C, serif } from "../lib/theme.js";
import { ABAS_COBRANCA, abaCobrancaDe, ehTelaDaCentral } from "../lib/cobrancaCentral.js";

// Barra de abas da Central de Cobranças. Só navega entre telas que já existem.
export default function BarraCobranca({ page, finTab, go, setFinTab }) {
  if (!ehTelaDaCentral(page, finTab)) return null;
  const atual = abaCobrancaDe(page, finTab);
  const ir = (a) => {
    if (a.finTab) setFinTab?.(a.finTab);
    go?.(a.page);
  };
  return (
    <div role="tablist" aria-label="Central de Cobranças" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 18, borderBottom: `1px solid ${C.border2}`, paddingBottom: 10 }}>
      <span style={{ fontFamily: serif, fontSize: 15, color: C.text, alignSelf: "center", marginRight: 8 }}>Central de Cobranças</span>
      {ABAS_COBRANCA.map((a) => {
        const ativa = a.id === atual;
        return (
          <button key={a.id} role="tab" aria-selected={ativa} onClick={() => !ativa && ir(a)} className="cw-btn"
            style={{ fontSize: 12.5, fontWeight: ativa ? 700 : 500, padding: "6px 12px", borderRadius: 999, border: `1px solid ${ativa ? C.cafe : C.border2}`, background: ativa ? C.cafe : "transparent", color: ativa ? "#fff" : C.text2, cursor: ativa ? "default" : "pointer" }}>
            {a.label}
          </button>
        );
      })}
    </div>
  );
}
