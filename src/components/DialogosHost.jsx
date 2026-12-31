import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { ConfirmDialog } from "./ui.jsx";
import { C, sans } from "../lib/theme.js";
import { registrarHost, duracaoDoAviso } from "../lib/dialogos.js";

// Desenha as confirmações e os avisos pedidos por lib/dialogos.js. Montar uma vez, na raiz do app.

const ESTILO = {
  erro: { cor: C.red, fundo: C.redPale, Icone: AlertCircle, papel: "alert" },
  sucesso: { cor: C.green, fundo: C.greenPale, Icone: CheckCircle2, papel: "status" },
  info: { cor: C.teal, fundo: C.tealPale, Icone: Info, papel: "status" },
};

let contador = 0;

export default function DialogosHost() {
  const [fila, setFila] = useState([]); // confirmações em espera; a primeira está na tela
  const [avisos, setAvisos] = useState([]);

  const fechar = useCallback((id) => setAvisos((a) => a.filter((x) => x.id !== id)), []);

  useEffect(() => registrarHost((p) => {
    if (p.tipo === "confirmar") { setFila((f) => [...f, p]); return; }
    const id = ++contador;
    setAvisos((a) => [...a.slice(-3), { id, ...p }]);
    setTimeout(() => fechar(id), duracaoDoAviso(p.nivel));
  }), [fechar]);

  const atual = fila[0];
  const responder = (v) => { atual?.resolver(v); setFila((f) => f.slice(1)); };

  return (
    <>
      <ConfirmDialog
        aberto={!!atual}
        titulo={atual?.titulo || "Confirmar ação"}
        mensagem={atual ? <span style={{ whiteSpace: "pre-line" }}>{atual.mensagem}</span> : ""}
        textoConfirmar={atual?.textoConfirmar || "Confirmar"}
        textoCancelar={atual?.textoCancelar || "Cancelar"}
        perigo={!!atual?.perigo}
        onConfirmar={() => responder(true)}
        onCancelar={() => responder(false)}
      />
      <div style={{ position: "fixed", right: 16, bottom: 16, left: 16, zIndex: 130, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, pointerEvents: "none" }}>
        {avisos.map((a) => {
          const { cor, fundo, Icone, papel } = ESTILO[a.nivel] || ESTILO.info;
          return (
            <div key={a.id} role={papel} style={{ pointerEvents: "auto", display: "flex", gap: 10, alignItems: "flex-start", maxWidth: 440, width: "100%", background: "#fff", border: `1px solid ${C.border2}`, borderLeft: `4px solid ${cor}`, borderRadius: 12, boxShadow: "0 8px 24px rgba(31,31,28,.16)", padding: "11px 12px", fontFamily: sans }}>
              <span style={{ width: 28, height: 28, borderRadius: 8, background: fundo, display: "grid", placeItems: "center", flexShrink: 0 }}><Icone size={16} color={cor} /></span>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.text2, lineHeight: 1.45, whiteSpace: "pre-line", paddingTop: 4 }}>{a.mensagem}</div>
              <button type="button" onClick={() => fechar(a.id)} aria-label="Fechar aviso" className="cw-btn" style={{ color: C.text3, padding: 4 }}><X size={15} /></button>
            </div>
          );
        })}
      </div>
    </>
  );
}
