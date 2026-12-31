import { useState } from "react";
import { confirmar } from "../../lib/dialogos.js";
import { ArrowLeftRight, ArrowRight, Trash2 } from "lucide-react";
import { Card, Btn, Field, Empty, Badge } from "../../components/ui.jsx";
import { C, serif, fmt, inp } from "../../lib/theme.js";
import { agruparTransferencias } from "../../lib/transferencias.js";
import { hojeSP } from "../../lib/financeiro.js";

const hojeISO = () => {
  const h = hojeSP();
  return `${h.ano}-${String(h.mes + 1).padStart(2, "0")}-${String(h.dia).padStart(2, "0")}`;
};
const saldoDe = (conta, lancamentos) =>
  (conta?.saldo || 0) + lancamentos
    .filter((l) => l.contaId === conta?.id && l.status === "pago")
    .reduce((s, l) => s + (l.tipo === "entrada" ? l.valor : -l.valor), 0);

export default function Transferencias({ contas, lancamentos, store, activeUnit }) {
  const vazio = () => ({ origemId: contas[0]?.id || "", destinoId: contas[1]?.id || "", valor: "", dataISO: hojeISO(), descricao: "" });
  const [f, setF] = useState(vazio);
  const [aviso, setAviso] = useState(null);

  if (contas.length < 2) {
    return <Card><Empty icon={ArrowLeftRight} title="São precisas duas contas" sub="Cadastre pelo menos dois bancos ou caixas em Cadastros → Bancos para transferir entre eles." /></Card>;
  }

  const nome = (id) => contas.find((c) => c.id === id)?.banco || "conta removida";
  const origem = contas.find((c) => c.id === f.origemId);
  const destino = contas.find((c) => c.id === f.destinoId);
  const valor = Number(f.valor) || 0;
  const historico = agruparTransferencias(lancamentos);

  const salvar = (e) => {
    e.preventDefault();
    const r = store.addTransferencia(activeUnit, { ...f, valor });
    if (!r.ok) { setAviso({ t: "erro", m: r.erro }); return; }
    setAviso({ t: "ok", m: `${fmt(valor)} de ${nome(f.origemId)} para ${nome(f.destinoId)}.` });
    setF({ ...vazio(), origemId: f.origemId, destinoId: f.destinoId });
  };
  const excluir = async (t) => {
    if (!await confirmar(`Enviar para a lixeira a transferência de ${fmt(t.valor)} do dia ${t.data}?\n\nA saída e a entrada vão juntas, e podem ser restauradas em Cadastros → Lixeira.`)) return;
    store.removeLancamento(t.lancamentoId);
    setAviso(null);
  };

  const opcoes = contas.map((c) => <option key={c.id} value={c.id}>{c.banco}{c.apelido ? ` · ${c.apelido}` : ""}</option>);
  const previa = (conta, delta) => conta && (
    <div style={{ fontSize: 11.5, color: C.text3, marginTop: 5 }}>
      Saldo {fmt(saldoDe(conta, lancamentos))}{valor > 0 ? <> → <b>{fmt(saldoDe(conta, lancamentos) + delta)}</b></> : null}
    </div>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(280px,380px) 1fr", gap: 16, alignItems: "start" }} className="cw-grid-stack">
      <Card>
        <div style={{ fontFamily: serif, fontSize: 19, marginBottom: 4 }}>Nova Transferência</div>
        <div style={{ fontSize: 12, color: C.text3, marginBottom: 16 }}>Move dinheiro de uma conta para outra. Não entra como receita nem como despesa.</div>
        <form onSubmit={salvar}>
          <Field label="Sai de">
            <select value={f.origemId} onChange={(e) => setF({ ...f, origemId: e.target.value })} style={inp}>{opcoes}</select>
            {previa(origem, -valor)}
          </Field>
          <Field label="Entra em">
            <select value={f.destinoId} onChange={(e) => setF({ ...f, destinoId: e.target.value })} style={inp}>{opcoes}</select>
            {f.origemId !== f.destinoId && previa(destino, valor)}
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Valor (R$)">
              <input type="number" min="0" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} style={inp} placeholder="0,00" />
            </Field>
            <Field label="Data">
              <input type="date" value={f.dataISO} onChange={(e) => setF({ ...f, dataISO: e.target.value })} style={inp} />
            </Field>
          </div>
          <Field label="Descrição (opcional)">
            <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} style={inp} placeholder="Ex.: reforço do caixa" />
          </Field>
          {aviso && <div role={aviso.t === "erro" ? "alert" : "status"} style={{ fontSize: 12.5, color: aviso.t === "erro" ? C.red : C.green, marginBottom: 12 }}>{aviso.t === "ok" ? "Transferência registrada: " : ""}{aviso.m}</div>}
          <Btn type="submit" style={{ width: "100%", justifyContent: "center" }}><ArrowLeftRight size={16} /> Transferir</Btn>
        </form>
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.border2}`, fontFamily: serif, fontSize: 18 }}>Transferências Feitas</div>
        {historico.length === 0 ? (
          <Empty icon={ArrowLeftRight} title="Nenhuma transferência" sub="As transferências entre contas aparecem aqui." />
        ) : historico.map((t, i) => (
          <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 18px", borderBottom: i < historico.length - 1 ? `1px solid ${C.border2}` : "none", flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, color: C.text3, minWidth: 74 }}>{t.data}</div>
            <div style={{ flex: 1, minWidth: 190 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5, fontWeight: 600, flexWrap: "wrap" }}>
                {t.origemId ? nome(t.origemId) : "?"} <ArrowRight size={14} color={C.text3} /> {t.destinoId ? nome(t.destinoId) : "?"}
                {!t.completa && <Badge color={C.red} bg={C.redPale}>Falta uma das pontas</Badge>}
              </div>
              <div style={{ fontSize: 11.5, color: C.text3 }}>{t.descricao}</div>
            </div>
            <div style={{ fontFamily: serif, fontSize: 16, color: C.teal }}>{fmt(t.valor)}</div>
            <button type="button" onClick={() => excluir(t)} className="cw-btn" title="Excluir transferência" aria-label="Excluir transferência" style={{ color: C.red, padding: 6 }}><Trash2 size={15} /></button>
          </div>
        ))}
      </Card>
    </div>
  );
}
