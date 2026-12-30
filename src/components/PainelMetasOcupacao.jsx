import { useState } from "react";
import { Target, DoorOpen, Pencil } from "lucide-react";
import { Card, Btn } from "./ui.jsx";
import { C, serif, fmt, fmtShort, inp } from "../lib/theme.js";
import { MESES_BR as MESES } from "../lib/dateUtils.js";
import { podeGravarEntidade } from "../lib/permissoes.js";
import { ocupacaoPorTipo, metasVsRealizado, normalizarMeta, distribuirAnual, HORAS_UTEIS_DIA } from "../lib/ocupacaoMetas.js";

const corPct = (p) => (p == null ? C.text4 : p >= 100 ? C.green : p >= 70 ? C.amber : C.red);

function Barra({ pct, cor }) {
  return (
    <div style={{ height: 6, background: C.cream, borderRadius: 4, overflow: "hidden" }}>
      <div style={{ width: `${Math.min(100, pct || 0)}%`, height: "100%", background: cor }} />
    </div>
  );
}

export function OcupacaoPorTipo({ salas, reservasDoMes, comp }) {
  const linhas = ocupacaoPorTipo(salas, reservasDoMes, { ano: comp.ano, mes: comp.mes });
  return (
    <Card className="cw-fade cw-fade-4">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <DoorOpen size={18} color={C.cafe} />
        <span style={{ fontFamily: serif, fontSize: 18, color: C.text }}>Ocupação por Tipo de Espaço · {MESES[comp.mes]}</span>
      </div>
      <div style={{ fontSize: 11.5, color: C.text4, marginBottom: 10 }}>
        Locação = espaços fixos contratados. Uso = horas reservadas ÷ capacidade de referência ({HORAS_UTEIS_DIA}h por dia útil).
      </div>
      {linhas.length === 0 ? <div style={{ fontSize: 13, color: C.text4, padding: "10px 0" }}>Nenhum espaço cadastrado.</div> : linhas.map((l, i) => (
        <div key={l.tipo} style={{ padding: "9px 0", borderTop: i ? `1px solid ${C.border2}` : "none" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600, color: C.text }}>
            <span>{l.tipo} <span style={{ fontWeight: 400, color: C.text3 }}>· {l.espacos} espaço(s)</span></span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 6, fontSize: 12, color: C.text3 }}>
            <div>
              Locados: <b style={{ color: C.text }}>{l.locados}/{l.espacos}</b> ({l.locacaoPct}%)
              <Barra pct={l.locacaoPct} cor={C.cafe} />
            </div>
            <div>
              {l.usoPct == null ? <>Uso por reserva: <b style={{ color: C.text }}>—</b> (sem espaço reservável)</> : <>Uso: <b style={{ color: C.text }}>{l.horasReservadas}h de {l.horasCapacidade}h</b> ({l.usoPct}%)</>}
              <Barra pct={l.usoPct || 0} cor={C.teal} />
            </div>
          </div>
        </div>
      ))}
    </Card>
  );
}

export function MetasComerciais({ store, unidadeId, comp, lancamentos, clientes }) {
  const [ano, setAno] = useState(comp.ano + (comp.mes >= 9 ? 1 : 0)); // a partir de outubro, a meta do ano seguinte
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(null);
  const [totalAnual, setTotalAnual] = useState("");
  const podeEditar = podeGravarEntidade(store.perfil, "metasComerciais", {});
  const salva = store.metaDe(unidadeId, ano);
  const r = metasVsRealizado({ ...normalizarMeta(salva, ano), ano }, { lancamentos, clientes });
  const temMeta = r.total.metaReceita > 0 || r.total.metaClientes > 0;

  const abrir = () => { const m = normalizarMeta(salva, ano); setRascunho({ receita: m.receita.map(String), clientesNovos: m.clientesNovos.map(String) }); setTotalAnual(""); setEditando(true); };
  const distribuir = () => { const t = Number(String(totalAnual).replace(/\./g, "").replace(",", ".")); if (t > 0) setRascunho((x) => ({ ...x, receita: distribuirAnual(t).map(String) })); };
  const salvar = () => {
    const num = (v) => { const n = Number(String(v).replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : 0; };
    store.salvarMeta(unidadeId, ano, { receita: rascunho.receita.map(num), clientesNovos: rascunho.clientesNovos.map((v) => Math.round(num(v))) });
    setEditando(false);
  };
  const celula = (kind, i, step) => (
    <input aria-label={`${kind === "receita" ? "Meta de receita" : "Meta de clientes novos"} ${MESES[i]}`} type="number" min="0" step={step} value={rascunho[kind][i]} onChange={(e) => setRascunho((x) => ({ ...x, [kind]: x[kind].map((v, j) => (j === i ? e.target.value : v)) }))} style={{ ...inp, padding: "4px 6px", fontSize: 12.5, width: "100%" }} />
  );

  return (
    <Card className="cw-fade cw-fade-4">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
        <Target size={18} color={C.cafe} />
        <span style={{ fontFamily: serif, fontSize: 18, color: C.text, flex: 1 }}>Metas Comerciais · {ano}</span>
        <select value={ano} onChange={(e) => { setAno(+e.target.value); setEditando(false); }} aria-label="Ano da meta" style={{ ...inp, width: "auto", padding: "4px 8px", fontSize: 12.5 }}>
          {[comp.ano, comp.ano + 1].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {podeEditar && !editando && <Btn variant="soft" style={{ padding: "5px 10px", fontSize: 12 }} onClick={abrir}><Pencil size={13} /> {temMeta ? "Editar Metas" : "Definir Metas"}</Btn>}
      </div>
      <div style={{ fontSize: 11.5, color: C.text4, marginBottom: 10 }}>Receita realizada = entradas pagas por competência (mesma base do Painel). Clientes novos = entrada no mês (campo "cliente desde").</div>

      {editando ? (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 10, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, color: C.text3 }}>Total anual de receita (R$)
              <input type="number" min="0" value={totalAnual} onChange={(e) => setTotalAnual(e.target.value)} style={{ ...inp, display: "block", width: 160, padding: "5px 8px" }} />
            </label>
            <Btn variant="ghost" style={{ padding: "6px 10px", fontSize: 12 }} onClick={distribuir}>Dividir Igualmente nos 12 Meses</Btn>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "60px 1fr 1fr", gap: 6, alignItems: "center", fontSize: 12.5 }}>
            <b style={{ fontSize: 11, color: C.text3 }}>MÊS</b><b style={{ fontSize: 11, color: C.text3 }}>RECEITA (R$)</b><b style={{ fontSize: 11, color: C.text3 }}>CLIENTES NOVOS</b>
            {MESES.map((m, i) => (<span key={m} style={{ display: "contents" }}><span>{m}</span>{celula("receita", i, "0.01")}{celula("clientesNovos", i, "1")}</span>))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Btn onClick={salvar}>Salvar Metas</Btn><Btn variant="ghost" onClick={() => setEditando(false)}>Cancelar</Btn>
          </div>
        </>
      ) : !temMeta ? (
        <div style={{ fontSize: 13, color: C.text4, padding: "10px 0" }}>Nenhuma meta definida para {ano}.{podeEditar ? ' Use "Definir Metas".' : " A gestão define as metas."}</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 12 }}>
            {[["Meta de receita", fmtShort(r.total.metaReceita), C.text], ["Realizado", fmtShort(r.total.receita), C.text], ["Atingido", r.total.receitaPct == null ? "—" : `${r.total.receitaPct}%`, corPct(r.total.receitaPct)], ["Clientes novos", `${r.total.clientesNovos}/${r.total.metaClientes}`, C.text]].map(([t, v, cor]) => (
              <div key={t}><div style={{ fontSize: 11.5, color: C.text3 }}>{t}</div><div style={{ fontFamily: serif, fontSize: 21, color: cor }}>{v}</div></div>
            ))}
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 480 }}>
              <thead><tr style={{ textAlign: "right", color: C.text3, fontSize: 11 }}>
                <th style={{ textAlign: "left", padding: "4px 6px" }}>MÊS</th><th style={{ padding: "4px 6px" }}>META</th><th style={{ padding: "4px 6px" }}>REALIZADO</th><th style={{ padding: "4px 6px" }}>%</th><th style={{ padding: "4px 6px" }}>CLIENTES</th>
              </tr></thead>
              <tbody>{r.linhas.map((l) => (
                <tr key={l.mes} style={{ textAlign: "right", borderTop: `1px solid ${C.border2}` }}>
                  <td style={{ textAlign: "left", padding: "5px 6px" }}>{MESES[l.mes]}</td>
                  <td style={{ padding: "5px 6px" }}>{l.metaReceita ? fmt(l.metaReceita) : "—"}</td>
                  <td style={{ padding: "5px 6px" }}>{fmt(l.receita)}</td>
                  <td style={{ padding: "5px 6px", fontWeight: 700, color: corPct(l.receitaPct) }}>{l.receitaPct == null ? "—" : `${l.receitaPct}%`}</td>
                  <td style={{ padding: "5px 6px" }}>{l.metaClientes ? `${l.clientesNovos}/${l.metaClientes}` : l.clientesNovos || "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
