import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Card, Badge, Btn } from "./ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { SITUACAO_CLIENTE } from "../lib/faturamentoConfronto.js";
import { baixarCSV, hojeArquivo } from "../lib/exportarTabela.js";

// Contratado × faturado × recebido do mês, por cliente, e a situação das notas fiscais.
// Os números vêm de lib/faturamentoConfronto.js; aqui é só a apresentação.

const COR_SITUACAO = {
  nao_faturado: C.red, faturado_a_menos: C.amber, faturado_acima: C.blue,
  em_aberto: C.teal, recebido: C.green, avulso: C.text3,
};
const LIMITE = 40;
const pct = (parte, todo) => (todo > 0 ? `${Math.round((parte / todo) * 100)}%` : "—");

export default function ConfrontoFaturamento({ confronto, notas, mesTexto, situacaoNota, onSituacaoNota }) {
  const [filtro, setFiltro] = useState("todas");
  const [aberto, setAberto] = useState(false);
  const [todos, setTodos] = useState(false);
  const { contratos: c, avulsos: a } = confronto.totais;

  const contagem = useMemo(() => {
    const r = {};
    for (const l of confronto.linhas) r[l.situacao] = (r[l.situacao] || 0) + 1;
    return r;
  }, [confronto]);
  const linhas = useMemo(
    () => confronto.linhas.filter((l) => filtro === "todas" || l.situacao === filtro),
    [confronto, filtro],
  );
  const visiveis = todos ? linhas : linhas.slice(0, LIMITE);

  const cartoes = [
    { rotulo: "Contratado", valor: fmt(c.contratado), sub: `${c.clientes} cliente${c.clientes === 1 ? "" : "s"} com contrato vigente`, cor: C.cafe },
    { rotulo: "Faturado dos Contratos", valor: fmt(c.faturado), sub: `${pct(c.faturado, c.contratado)} do contratado`, cor: C.teal },
    { rotulo: "Recebido", valor: fmt(c.recebido), sub: `${pct(c.recebido, c.faturado)} do faturado`, cor: C.green },
    { rotulo: "Ainda a Faturar", valor: fmt(c.aFaturar), sub: c.naoFaturados ? `${c.naoFaturados} cliente${c.naoFaturados === 1 ? "" : "s"} sem cobrança` : "nada pendente de faturar", cor: c.aFaturar > 0 ? C.red : C.green },
    { rotulo: "A Receber", valor: fmt(c.aReceber), sub: "faturado e ainda não pago", cor: C.amber },
  ];
  const notasBotoes = [
    ["emitida", "Emitidas", notas.emitida, C.green, null],
    ["nota_processando", "Processando", notas.processando, C.amber, "nota_processando"],
    ["nota_falha", "Com Falha", notas.falha, C.red, "nota_falha"],
    ["sem_nota", "Sem Nota", notas.sem_nota, C.text2, "sem_nota"],
  ];

  const exportar = () => baixarCSV(`contratado-faturado-recebido-${hojeArquivo()}`, [
    { titulo: "Cliente", valor: (l) => l.cliente }, { titulo: "CPF/CNPJ", valor: (l) => l.documento },
    { titulo: "Situação", valor: (l) => SITUACAO_CLIENTE[l.situacao] }, { titulo: "Contratado", valor: (l) => l.contratado },
    { titulo: "Faturado", valor: (l) => l.faturado }, { titulo: "Recebido", valor: (l) => l.recebido },
    { titulo: "A Faturar", valor: (l) => l.aFaturar }, { titulo: "A Receber", valor: (l) => l.aReceber },
    { titulo: "Contratos", valor: (l) => l.contratos.map((k) => k.plano || "Contrato").join(" + ") },
  ], linhas);

  const th = { textAlign: "left", padding: "9px 12px", fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.6, whiteSpace: "nowrap" };
  const td = { padding: "9px 12px", fontSize: 12.5, borderTop: `1px solid ${C.border2}`, verticalAlign: "top" };
  const num = { ...td, textAlign: "right", whiteSpace: "nowrap" };

  return (
    <Card style={{ padding: 14, marginBottom: 14 }}>
      <div style={{ fontFamily: serif, fontSize: 16, marginBottom: 2 }}>Contratado × Faturado × Recebido</div>
      <div style={{ fontSize: 12, color: C.text3, marginBottom: 12, maxWidth: 760 }}>
        {mesTexto}. Contratado = mensalidade dos contratos ativos e vigentes no mês. Faturado e recebido = boletos e cobranças desses clientes,
        sem cancelados nem testes.
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginBottom: 10 }}>
        {cartoes.map((k) => (
          <div key={k.rotulo} style={{ background: "#fff", borderRadius: 12, padding: "11px 13px", border: `1px solid ${C.border2}`, borderLeft: `4px solid ${k.cor}` }}>
            <div style={{ fontSize: 12, color: C.text3 }}>{k.rotulo}</div>
            <div style={{ fontFamily: serif, fontSize: 19, color: k.cor }}>{k.valor}</div>
            <div style={{ fontSize: 11, color: C.text4 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 12, color: C.text3, marginBottom: 12 }}>
        Fora de contrato (avulsos): faturado <b style={{ color: C.text2 }}>{fmt(a.faturado)}</b> · recebido <b style={{ color: C.text2 }}>{fmt(a.recebido)}</b> · a receber <b style={{ color: C.text2 }}>{fmt(a.aReceber)}</b>
        {" "}({a.clientes} cliente{a.clientes === 1 ? "" : "s"}). Não entram nos números acima.
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <span style={{ fontSize: 12, color: C.text3, fontWeight: 600 }}>Notas Fiscais:</span>
        {notasBotoes.map(([id, rotulo, n, cor, filtroId]) => (
          <button
            key={id}
            type="button"
            className="cw-btn"
            disabled={!filtroId}
            aria-pressed={!!filtroId && situacaoNota === filtroId}
            onClick={() => filtroId && onSituacaoNota(situacaoNota === filtroId ? "todas" : filtroId)}
            style={{
              padding: "5px 11px", borderRadius: 999, fontSize: 12, border: `1px solid ${cor}55`, color: cor, background: "#fff",
              outline: filtroId && situacaoNota === filtroId ? `2px solid ${cor}` : "none", cursor: filtroId ? "pointer" : "default",
            }}
          >
            {rotulo}: <b>{n}</b>
          </button>
        ))}
        {notas.sem_nota > 0 && (
          <span style={{ fontSize: 11.5, color: C.text4 }}>
            {notas.semNotaPagas} das sem nota já {notas.semNotaPagas === 1 ? "foi paga" : "foram pagas"} · {fmt(notas.valorSemNota)} sem nota
          </span>
        )}
      </div>

      <button type="button" className="cw-btn" aria-expanded={aberto} onClick={() => setAberto(!aberto)} style={{ color: C.cafe, fontWeight: 600, fontSize: 12.5 }}>
        {aberto ? "Ocultar Clientes" : `Ver Clientes (${confronto.linhas.length})`}
        {!aberto && contagem.nao_faturado ? ` · ${contagem.nao_faturado} ainda não faturado${contagem.nao_faturado === 1 ? "" : "s"}` : ""}
      </button>

      {aberto && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <select aria-label="Situação do cliente" value={filtro} onChange={(e) => { setFiltro(e.target.value); setTodos(false); }} style={{ ...inp, width: "auto", flex: "0 1 280px" }}>
              <option value="todas">Todas as situações ({confronto.linhas.length})</option>
              {Object.entries(SITUACAO_CLIENTE).map(([id, r]) => <option key={id} value={id}>{r} ({contagem[id] || 0})</option>)}
            </select>
            <Btn variant="ghost" onClick={exportar} disabled={!linhas.length}><Download size={15} /> Exportar Excel (CSV)</Btn>
          </div>
          {!linhas.length ? (
            <div style={{ fontSize: 12.5, color: C.text3, padding: "8px 2px" }}>Nenhum cliente nesta situação.</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>CLIENTE</th><th style={th}>SITUAÇÃO</th>
                    {["CONTRATADO", "FATURADO", "RECEBIDO", "A FATURAR"].map((h) => <th key={h} style={{ ...th, textAlign: "right" }}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((l) => (
                    <tr key={l.chave} className="cw-row">
                      <td style={{ ...td, minWidth: 190 }}>
                        <div style={{ fontWeight: 600 }}>{l.cliente}</div>
                        {l.contratos.length > 0 && <div style={{ fontSize: 11, color: C.text4 }}>{l.contratos.map((k) => k.plano || "Contrato").join(" + ")}</div>}
                      </td>
                      <td style={td}><Badge color={COR_SITUACAO[l.situacao]}>{SITUACAO_CLIENTE[l.situacao]}</Badge></td>
                      <td style={num}>{l.contratado > 0 ? fmt(l.contratado) : "—"}</td>
                      <td style={num}>{fmt(l.faturado)}</td>
                      <td style={num}>{fmt(l.recebido)}</td>
                      <td style={{ ...num, color: l.aFaturar > 0 ? C.red : C.text3, fontWeight: l.aFaturar > 0 ? 600 : 400 }}>{l.aFaturar > 0 ? fmt(l.aFaturar) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {linhas.length > LIMITE && (
                <button type="button" className="cw-btn" onClick={() => setTodos(!todos)} style={{ color: C.cafe, fontWeight: 600, fontSize: 12.5, marginTop: 8 }}>
                  {todos ? "Mostrar Menos" : `Mostrar Todos (${linhas.length})`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
