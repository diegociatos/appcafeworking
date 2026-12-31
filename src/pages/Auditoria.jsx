import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, CalendarPlus, UserMinus, FileText, RefreshCw, Download, ChevronDown, ChevronRight, Search } from "lucide-react";
import { Card, Badge, PageHead, Empty } from "../components/ui.jsx";
import { C, serif, inp } from "../lib/theme.js";
import { useStore } from "../lib/store.jsx";
import { fetchAuditLogsDb } from "../lib/supabaseDb.js";
import { supabaseConfigured } from "../lib/supabaseAuth.js";
import { rotuloAcao, rotuloEntidade, detalheLegivel, resumoLinha, filtrarLogs, opcoesDeFiltro, auditoriaCSV } from "../lib/auditoriaView.js";

// Ícone e cor por família de ação; o texto vem de auditoriaView.js. Ação nova cai no genérico.
const ICONE = { reserva: [CalendarPlus, C.teal], usuario: [UserMinus, C.red], nfse: [FileText, C.cafe] };
const icone = (acao) => ICONE[String(acao || "").split(".")[0]] || [ShieldCheck, C.text3];
const POR_PAGINA = 50;

const fmtData = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch { return iso; }
};

const VAZIO = { acao: "", entidade: "", ator: "", de: "", ate: "", busca: "" };

export default function Auditoria() {
  const store = useStore();
  const [logs, setLogs] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [f, setF] = useState(VAZIO);
  const [pagina, setPagina] = useState(1);
  const [aberto, setAberto] = useState(null);

  const carregar = () => {
    if (!supabaseConfigured) { setLogs([]); return; }
    setCarregando(true);
    fetchAuditLogsDb().then((rows) => setLogs(rows || [])).finally(() => setCarregando(false));
  };
  useEffect(() => { carregar(); }, []);

  const opcoes = useMemo(() => opcoesDeFiltro(logs), [logs]);
  const lista = useMemo(() => filtrarLogs(logs, f), [logs, f]);
  const visiveis = lista.slice(0, pagina * POR_PAGINA);
  const filtrando = Object.values(f).some(Boolean);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setPagina(1); };

  // Nome legível no lugar de ids internos (sala, usuário).
  const salas = store.salasDe ? store.salasDe(store.activeUnit) : [];
  const resolvedores = { sala_id: (id) => salas.find((s) => s.id === id)?.nome || "" };

  const exportar = () => {
    const blob = new Blob([auditoriaCSV(lista)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const sel = { ...inp, width: "auto", padding: "6px 10px", fontSize: 12.5 };
  return (
    <div>
      <PageHead
        title="Auditoria"
        sub="Trilha de ações sensíveis (reservas, equipe, notas fiscais, acessos, créditos). Registro append-only gravado no servidor: não dá para editar nem apagar pelo app."
        action={
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={exportar} disabled={!lista.length} className="cw-btn"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.white, color: C.text2, fontWeight: 600, fontSize: 13, opacity: lista.length ? 1 : 0.5 }}>
              <Download size={15} /> Exportar Excel (CSV)
            </button>
            <button onClick={carregar} className="cw-btn"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.white, color: C.text2, fontWeight: 600, fontSize: 13 }}>
              <RefreshCw size={15} className={carregando ? "cw-spin" : ""} /> Atualizar
            </button>
          </div>
        }
      />

      {!supabaseConfigured ? (
        <Card><Empty icon={ShieldCheck} title="Auditoria disponível no ambiente real" sub="Em modo demonstração não há trilha de auditoria. Quando conectado ao banco, os eventos do servidor aparecem aqui." /></Card>
      ) : (
        <>
          {logs.length > 0 && (
            <Card style={{ padding: 12, marginBottom: 14 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ position: "relative", flex: "1 1 200px", minWidth: 180 }}>
                  <Search size={14} color={C.text4} style={{ position: "absolute", left: 10, top: 9 }} />
                  <input aria-label="Buscar na auditoria" placeholder="Buscar por cliente, número, e-mail…" value={f.busca} onChange={set("busca")} style={{ ...inp, paddingLeft: 30, padding: "6px 10px 6px 30px", fontSize: 12.5, width: "100%" }} />
                </div>
                <select aria-label="Filtrar por ação" value={f.acao} onChange={set("acao")} style={sel}>
                  <option value="">Todas as ações</option>
                  {opcoes.acoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo} ({o.n})</option>)}
                </select>
                <select aria-label="Filtrar por módulo" value={f.entidade} onChange={set("entidade")} style={sel}>
                  <option value="">Todos os módulos</option>
                  {opcoes.entidades.map((o) => <option key={o.valor || "x"} value={o.valor}>{o.rotulo} ({o.n})</option>)}
                </select>
                <select aria-label="Filtrar por usuário" value={f.ator} onChange={set("ator")} style={sel}>
                  <option value="">Todos os usuários</option>
                  {opcoes.atores.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo} ({o.n})</option>)}
                </select>
                <label style={{ fontSize: 12, color: C.text3 }}>De <input type="date" value={f.de} onChange={set("de")} style={sel} /></label>
                <label style={{ fontSize: 12, color: C.text3 }}>Até <input type="date" value={f.ate} onChange={set("ate")} style={sel} /></label>
                {filtrando && <button onClick={() => { setF(VAZIO); setPagina(1); }} className="cw-btn" style={{ padding: "6px 12px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, border: `1px solid ${C.border}`, background: C.white, color: C.text2 }}>Limpar Filtros</button>}
              </div>
              <div style={{ fontSize: 11.5, color: C.text4, marginTop: 8 }}>{lista.length} de {logs.length} registro(s) · os 500 mais recentes</div>
            </Card>
          )}

          {lista.length === 0 ? (
            <Card><Empty icon={ShieldCheck} title={carregando ? "Carregando…" : filtrando ? "Nada com esses filtros" : "Nenhum evento registrado"} sub={filtrando ? "Ajuste ou limpe os filtros." : "Ações como criar reserva, excluir membro da equipe e emitir nota fiscal aparecem aqui assim que acontecem."} /></Card>
          ) : (
            <Card style={{ padding: 0, overflow: "hidden" }}>
              {visiveis.map((l, i) => {
                const [Icon, cor] = icone(l.acao);
                const resumo = resumoLinha(l.detalhe);
                const id = l.id || i;
                const abertoAqui = aberto === id;
                const linhas = abertoAqui ? detalheLegivel(l.detalhe, resolvedores) : [];
                return (
                  <div key={id} style={{ borderBottom: i < visiveis.length - 1 ? `1px solid ${C.border2}` : "none" }}>
                    <div onClick={() => setAberto(abertoAqui ? null : id)} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "13px 18px", cursor: "pointer" }}>
                      <div style={{ width: 34, height: 34, borderRadius: 9, background: `${cor}16`, display: "grid", placeItems: "center", flexShrink: 0, marginTop: 1 }}>
                        <Icon size={17} color={cor} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 14, fontWeight: 600 }}>{rotuloAcao(l.acao)}</span>
                          <Badge color={cor}>{rotuloEntidade(l.entidade)}</Badge>
                        </div>
                        {resumo && <div style={{ fontSize: 12.5, color: C.text2, marginTop: 3 }}>{resumo}</div>}
                        <div style={{ fontSize: 11.5, color: C.text4, marginTop: 3 }}>
                          {l.ator_email || "Sistema (automático)"}{l.ip ? ` · ${l.ip}` : ""}
                        </div>
                      </div>
                      <div style={{ fontFamily: serif, fontSize: 12, color: C.text3, whiteSpace: "nowrap", flexShrink: 0, marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
                        {fmtData(l.created_at)} {abertoAqui ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </div>
                    </div>
                    {abertoAqui && (
                      <div style={{ padding: "0 18px 14px 64px", fontSize: 12.5 }}>
                        {linhas.length === 0 ? <span style={{ color: C.text4 }}>Sem detalhes registrados.</span> : (
                          <div style={{ display: "grid", gridTemplateColumns: "minmax(120px,max-content) 1fr", gap: "4px 14px" }}>
                            {linhas.map((x, n) => (<span key={`${x.rotulo}-${n}`} style={{ display: "contents" }}><span style={{ color: C.text3 }}>{x.rotulo}</span><span style={{ color: C.text, wordBreak: "break-word" }}>{x.valor}</span></span>))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {visiveis.length < lista.length && (
                <button onClick={() => setPagina((p) => p + 1)} className="cw-btn" style={{ width: "100%", padding: 12, border: "none", borderTop: `1px solid ${C.border2}`, background: C.cream, color: C.text2, fontWeight: 600, fontSize: 13 }}>
                  Mostrar mais ({lista.length - visiveis.length} restantes)
                </button>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
