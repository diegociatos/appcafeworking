import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, ArrowRight, Search } from "lucide-react";
import { Card, Badge, Btn, PageHead, Empty } from "../components/ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { useStore } from "../lib/store.jsx";
import { hojeSP } from "../lib/financeiro.js";
import { podeAcao } from "../lib/permissoes.js";
import {
  AREAS, PRIORIDADES, STATUS_TRABALHO, montarPendencias, aplicarTrabalho, ordenarFila, resumoPendencias,
} from "../lib/pendencias.js";

const COR_PRIORIDADE = { alta: C.red, media: C.amber, baixa: C.blue };
const COR_SITUACAO = { aberta: C.text3, em_andamento: C.teal, atrasada: C.red, adiada: C.amber, resolvida: C.green };
const ROTULO_SITUACAO = { ...STATUS_TRABALHO, atrasada: "Atrasada" };
const dataBR = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

const FILTROS_STATUS = [
  ["fila", "Na fila"], ["atrasada", "Atrasadas"], ["adiada", "Adiadas"], ["resolvida", "Resolvidas"], ["todas", "Todas"],
];

// Fila única de trabalho: pendências financeiras, comerciais e operacionais da unidade.
export default function CentralPendencias({ go, setFinTab }) {
  const store = useStore();
  const { activeUnit, perfil } = store;
  const [area, setArea] = useState("todas");
  const [prioridade, setPrioridade] = useState("todas");
  const [statusFiltro, setStatusFiltro] = useState("fila");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(null);
  const hoje = hojeSP();

  const veFinanceiro = podeAcao(perfil, "financeiro", "ver") || perfil === "franqueador";

  const todas = useMemo(() => {
    const clientes = (store.clientes || []).filter((c) => c.unidadeId === activeUnit);
    const nomeCliente = (l) => l.clienteNome || clientes.find((c) => c.id === l.clienteId)?.nome || "";
    const fimDoContrato = (c) => ({ comp: store.compFimContrato(c), ano: store.anoFimContrato(c), mes: store.mesFimContrato(c) });
    const base = montarPendencias({
      lancamentos: veFinanceiro ? store.lancamentosDe(activeUnit) : [],
      contratos: veFinanceiro ? store.contratosDe(activeUnit) : [],
      leads: (store.leads || []).filter((l) => l.unidadeId === activeUnit),
      correspondencias: store.correspondenciasDe(activeUnit),
      reservas: (store.reservas || []).filter((r) => r.unidadeId === activeUnit),
      estoque: store.estoqueDe(activeUnit),
      nomeCliente, fimDoContrato,
    }, hoje);
    return aplicarTrabalho(base, store.pendenciasTrabDe(activeUnit), hoje);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUnit, veFinanceiro, store.lancamentos, store.contratos, store.leads, store.correspondencias, store.reservas, store.estoque, store.clientes, store.pendenciasTrab]);

  const resumo = resumoPendencias(todas);
  const visiveis = ordenarFila(todas.filter((p) => {
    if (area !== "todas" && p.area !== area) return false;
    if (prioridade !== "todas" && p.prioridade !== prioridade) return false;
    const naFila = ["aberta", "em_andamento", "atrasada"].includes(p.situacao);
    if (statusFiltro === "fila" && !naFila) return false;
    if (["atrasada", "adiada", "resolvida"].includes(statusFiltro) && p.situacao !== statusFiltro) return false;
    const q = busca.trim().toLowerCase();
    return !q || `${p.registro} ${p.cliente} ${p.tipo} ${p.responsavel}`.toLowerCase().includes(q);
  }));

  const abrirTela = (p) => {
    if (p.destino.finTab) setFinTab?.(p.destino.finTab);
    go(p.destino.page);
  };
  const salvar = (p, patch) => store.salvarPendenciaTrab(activeUnit, p.chave, patch);

  const cards = [
    ["Na fila", resumo.abertas, C.text, null],
    ["Atrasadas", resumo.atrasadas, C.red, "atrasada"],
    ...Object.values(AREAS).filter((a) => a.id !== "financeira" || veFinanceiro).map((a) => [a.rotulo, resumo.porArea[a.id] || 0, C.teal, a.id]),
  ];

  return (
    <div>
      <PageHead title="Central de Pendências" sub="Tudo o que precisa de ação na unidade, financeiro, comercial e operação, em uma fila só. Cada ocorrência aparece uma vez." />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
        {cards.map(([rot, n, cor, alvo]) => (
          <Card key={rot} style={{ cursor: alvo ? "pointer" : "default", padding: "12px 16px" }}
            onClick={() => { if (alvo === "atrasada") { setStatusFiltro("atrasada"); setArea("todas"); } else if (alvo) { setArea(alvo); setStatusFiltro("fila"); } }}>
            <div style={{ fontSize: 12.5, color: C.text3 }}>{rot}</div>
            <div style={{ fontFamily: serif, fontSize: 26, color: cor }}>{n}</div>
          </Card>
        ))}
      </div>

      <Card style={{ marginBottom: 14, padding: "12px 16px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 220px" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: C.text4 }} />
            <input aria-label="Buscar pendência" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, registro ou responsável" style={{ ...inp, paddingLeft: 30, width: "100%" }} />
          </div>
          <select aria-label="Filtrar área" value={area} onChange={(e) => setArea(e.target.value)} style={{ ...inp, width: "auto" }}>
            <option value="todas">Todas as áreas</option>
            {Object.values(AREAS).filter((a) => a.id !== "financeira" || veFinanceiro).map((a) => <option key={a.id} value={a.id}>{a.rotulo}</option>)}
          </select>
          <select aria-label="Filtrar prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value)} style={{ ...inp, width: "auto" }}>
            <option value="todas">Todas as prioridades</option>
            {Object.entries(PRIORIDADES).map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
          </select>
          <select aria-label="Filtrar situação" value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)} style={{ ...inp, width: "auto" }}>
            {FILTROS_STATUS.map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
          </select>
        </div>
      </Card>

      {visiveis.length === 0 ? (
        <Card><Empty icon={CheckCircle2} title="Nada por aqui" sub={todas.length === 0 ? "Nenhuma pendência na unidade: tudo em dia." : "Nenhuma pendência com esses filtros."} /></Card>
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "84px minmax(200px,2fr) 110px 100px 100px 120px 40px", gap: 10, padding: "10px 16px", fontSize: 11.5, fontWeight: 700, color: C.text3, borderBottom: `1px solid ${C.border2}` }}>
            <span>Prioridade</span><span>Tipo e registro</span><span>Responsável</span><span>Identificada</span><span>Prazo</span><span>Status</span><span />
          </div>
          {visiveis.map((p) => {
            const expandido = aberto === p.chave;
            return (
              <div key={p.chave} style={{ borderTop: `1px solid ${C.border2}`, borderLeft: `4px solid ${COR_PRIORIDADE[p.prioridade]}` }}>
                <div style={{ display: "grid", gridTemplateColumns: "84px minmax(200px,2fr) 110px 100px 100px 120px 40px", gap: 10, padding: "10px 16px", alignItems: "center", fontSize: 12.5 }}>
                  <Badge color={COR_PRIORIDADE[p.prioridade]}>{PRIORIDADES[p.prioridade]}</Badge>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: C.text }}>{p.tipo}{p.valor > 0 ? ` · ${fmt(p.valor)}` : ""}</div>
                    <div style={{ color: C.text3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {[...new Set([p.cliente, p.registro, p.detalhe].filter(Boolean))].join(" · ")}
                    </div>
                  </div>
                  <span style={{ color: C.text2 }}>{p.responsavel}</span>
                  <span style={{ color: C.text2 }}>{dataBR(p.identificadaEm)}</span>
                  <span style={{ color: p.situacao === "atrasada" ? C.red : C.text2, fontWeight: p.situacao === "atrasada" ? 700 : 400 }}>{dataBR(p.prazo)}</span>
                  <Badge color={COR_SITUACAO[p.situacao]}>{ROTULO_SITUACAO[p.situacao]}</Badge>
                  <button onClick={() => setAberto(expandido ? null : p.chave)} className="cw-btn" aria-label={expandido ? "Fechar detalhes" : "Abrir detalhes"} aria-expanded={expandido} style={{ color: C.text3 }}>
                    {expandido ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>
                {expandido && (
                  <div style={{ padding: "4px 16px 14px 100px", background: C.cream2 }}>
                    <div style={{ fontSize: 12.5, color: C.text2, margin: "8px 0" }}>Ação necessária: <b>{p.acao}</b></div>
                    {p.itens.length > 0 && (
                      <div style={{ maxHeight: 160, overflowY: "auto", marginBottom: 10, fontSize: 12 }}>
                        {p.itens.map((it) => (
                          <div key={it.id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderTop: `1px solid ${C.border2}` }}>
                            <span style={{ color: C.text2 }}>{it.nome}</span><span style={{ fontWeight: 600 }}>{fmt(it.valor)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
                      <label style={{ fontSize: 11.5, color: C.text3 }}>Responsável
                        <input defaultValue={p.responsavel} onBlur={(e) => e.target.value !== p.responsavel && salvar(p, { responsavel: e.target.value.trim() })} style={{ ...inp, display: "block", width: 150 }} />
                      </label>
                      <label style={{ fontSize: 11.5, color: C.text3 }}>Prazo
                        <input type="date" defaultValue={p.prazo} onBlur={(e) => e.target.value !== p.prazo && salvar(p, { prazo: e.target.value })} style={{ ...inp, display: "block", width: 150 }} />
                      </label>
                      <label style={{ fontSize: 11.5, color: C.text3, flex: "1 1 200px" }}>Anotação
                        <input defaultValue={p.nota} onBlur={(e) => e.target.value !== p.nota && salvar(p, { nota: e.target.value })} style={{ ...inp, display: "block", width: "100%" }} />
                      </label>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                      <Btn onClick={() => abrirTela(p)}>{p.acao} <ArrowRight size={14} /></Btn>
                      {p.status !== "em_andamento" && <Btn variant="ghost" onClick={() => salvar(p, { status: "em_andamento" })}>Em andamento</Btn>}
                      {p.status !== "resolvida" && <Btn variant="ghost" onClick={() => salvar(p, { status: "resolvida" })}>Marcar como resolvida</Btn>}
                      {p.status !== "aberta" && <Btn variant="ghost" onClick={() => salvar(p, { status: "aberta" })}>Reabrir</Btn>}
                    </div>
                    <div style={{ fontSize: 11, color: C.text4, marginTop: 8 }}>
                      Resolver de verdade é corrigir a origem (receber, faturar, atender): a pendência sai da fila sozinha. O status manual só organiza o trabalho da equipe.
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
