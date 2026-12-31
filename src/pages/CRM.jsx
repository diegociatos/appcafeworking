import { useState, useEffect, useRef } from "react";
import AtendimentoLead, { dataAtendimento } from "../components/AtendimentoLead.jsx";
import { crmApi } from "../lib/crmApi.js";
import { getSession } from "../lib/supabaseAuth.js";
import {
  Plus, Instagram, Globe, MessageCircle, Search as SearchIcon,
  Tag, Settings2, Trash2, Check, CheckCircle2, AlertTriangle, Phone, XCircle, RotateCcw, Download,
} from "lucide-react";
import { Card, Badge, Btn, PageHead, Modal, Field } from "../components/ui.jsx";
import { C, serif, sans, fmt, fmtShort, inp } from "../lib/theme.js";
import { UNIDADES } from "../lib/data.js";
import { useStore } from "../lib/store.jsx";
import { hojeBRT } from "../lib/direitosPlano.js";
import { baixarCSV, hojeArquivo } from "../lib/exportarTabela.js";
import {
  SERVICOS, MOTIVOS_PERDA, AGRUPAMENTOS, rotuloServico, servicoDoLead, diasEntre, ultimoContatoDe,
  registrarContato, marcarPerdido, reabrirLead, alertasDeLeads, desempenhoComercial, motivosDePerda,
} from "../lib/crmGestao.js";

const ORIGEM_ICON = {
  Instagram: Instagram,
  Site: Globe,
  WhatsApp: MessageCircle,
  "Google Ads": SearchIcon,
};

const ORIGEM_COR = {
  Instagram: "#E1306C",
  Site: C.teal,
  WhatsApp: "#25D366",
  "Google Ads": "#4285F4",
};

// Paleta para colorir novas fases do funil
const PALETA = [C.text3, C.blue, C.amber, C.cafe, C.green, C.teal, C.red, C.cafe2, C.teal3];

const origemCor = (o) => ORIGEM_COR[o] || C.cafe2;
const origemIcon = (o) => ORIGEM_ICON[o] || Tag;

export default function CRM({ go }) {
  const { activeUnit, unidadeAtiva, meuPerfil, leads: leadsAll, setLeads, crmEtapas: etapas, setCrmEtapas: setEtapas, crmOrigens: origens, setCrmOrigens: setOrigens, criarClienteConfirmado, planosDe } = useStore();
  const [leadAtendido, setLeadAtendido] = useState(null);
  const [crm, setCrm] = useState({ atendimentos: [], comentarios: [], retornos: [] });
  const [erroAtendimentos, setErroAtendimentos] = useState('');
  const [carregandoAtendimentos, setCarregandoAtendimentos] = useState(crmApi.configured);
  const [erroMovimento, setErroMovimento] = useState('');
  const [movendoLead, setMovendoLead] = useState(null);
  const unidadeRef = useRef(activeUnit);
  const versaoLeitura = useRef(0);
  unidadeRef.current = activeUnit;
  useEffect(() => {
    setLeadAtendido(null);
    if (!crmApi.configured) return;
    let ativo = true;
    setCrm({ atendimentos: [], comentarios: [], retornos: [] });
    setCarregandoAtendimentos(true);
    const carregar = async () => {
      const versao = ++versaoLeitura.current;
      try {
        const dados = await crmApi.carregar(activeUnit);
        if (ativo && versao === versaoLeitura.current) { setCrm(dados); setErroAtendimentos(''); }
      } catch (e) { if (ativo && versao === versaoLeitura.current) setErroAtendimentos(e.message); }
      finally { if (ativo && versao === versaoLeitura.current) setCarregandoAtendimentos(false); }
    };
    carregar();
    const timer = setInterval(carregar, 30000);
    return () => { ativo = false; clearInterval(timer); };
  }, [activeUnit]);
  const registrarAtendimento = async (acao, extra = {}, idLead = leadAtendido?.id) => {
    const unidadeId = activeUnit;
    const leadId = idLead;
    if (crmApi.configured) {
      ++versaoLeitura.current;
      try { await crmApi.registrar(unidadeId, leadId, acao, extra); }
      catch (e) {
        // Atualiza o responsável também quando outro usuário ganhou a disputa.
        const versao = ++versaoLeitura.current;
        try { const dados = await crmApi.carregar(unidadeId); if (unidadeRef.current === unidadeId && versao === versaoLeitura.current) setCrm(dados); } catch { /* erro original continua visível */ }
        throw e;
      }
      const versao = ++versaoLeitura.current;
      try {
        const dados = await crmApi.carregar(unidadeId);
        if (unidadeRef.current === unidadeId && versao === versaoLeitura.current) { setCrm(dados); setErroAtendimentos(''); setCarregandoAtendimentos(false); }
      } catch {
        throw new Error('Registro salvo, mas não foi possível atualizar a tela. Atualize o quadro antes de registrar novamente.');
      }
      return;
    }
    const usuario = getSession()?.user;
    const autorId = usuario?.id || 'demo-usuario';
    const autorNome = meuPerfil.nome || usuario?.email || 'Usuário de demonstração';
    const agora = new Date().toISOString();
    setCrm(prev => {
      if (acao === 'assumir') return { ...prev, atendimentos: [...prev.atendimentos, { unidade_id: unidadeId, lead_id: leadId, responsavel_id: autorId, responsavel_nome: autorNome, assumido_em: agora }] };
      if (acao === 'comentar') {
        const id = crypto.randomUUID();
        const dono = prev.atendimentos.find(a => a.unidade_id === unidadeId && a.lead_id === leadId);
        return { ...prev, comentarios: [...prev.comentarios, { id, unidade_id: unidadeId, lead_id: leadId, autor_id: autorId, autor_nome: autorNome, texto: extra.p_texto.trim(), created_at: agora }], retornos: extra.p_retorno_em ? [{ id: crypto.randomUUID(), unidade_id: unidadeId, lead_id: leadId, comentario_id: id, responsavel_id: dono.responsavel_id, agendado_para: extra.p_retorno_em, status: 'agendado' }, ...prev.retornos] : prev.retornos };
      }
      return { ...prev, retornos: prev.retornos.map(r => r.id === extra.p_retorno_id ? { ...r, status: acao === 'concluir' ? 'concluido' : 'cancelado' } : r) };
    });
  };
  const [convertido, setConvertido] = useState(null); // { cliente, lead }
  const [convertendo, setConvertendo] = useState(null); // id do lead em conversão
  const [erroConversao, setErroConversao] = useState(null); // { id, mensagem }

  /**
   * Converte o lead em cliente. Só marca o lead como fechado e mostra o sucesso
   * DEPOIS que a gravação confirmou — antes a tela dizia "convertido" mesmo
   * quando o banco recusava e o cliente sumia no próximo recarregamento.
   */
  const converterEmCliente = async (l) => {
    if (convertendo) return;
    setConvertendo(l.id);
    setErroConversao(null);
    const planos = planosDe ? planosDe(activeUnit) : [];
    const planoMatch = planos.find((p) => (l.interesse || "").toLowerCase().includes((p.nome || "").toLowerCase()) || (p.nome || "").toLowerCase().includes((l.interesse || "").toLowerCase()));
    try {
      const cli = await criarClienteConfirmado({
        nome: l.empresa || l.nome, plano: planoMatch?.nome || l.interesse || "Plano", unidade: unidadeAtiva?.nome,
        unidadeId: activeUnit,
        tel: l.tel || "", email: l.email || "", cnpj: l.documento || "", contato: l.nome, fiscal: false,
      });
      setLeads((ls) => ls.map((x) => (x.id === l.id ? { ...x, etapa: "fechado", convertidoEm: new Date().toISOString(), ultimoContatoEm: new Date().toISOString() } : x)));
      setConvertido({ cliente: cli, lead: l });
    } catch (e) {
      setErroConversao({
        id: l.id,
        mensagem: e?.message || "Não foi possível criar o cliente agora. O lead continua onde estava; tente de novo.",
      });
    } finally {
      setConvertendo(null);
    }
  };
  // Funil por unidade: cada coworking tem seus próprios leads.
  const leads = leadsAll.filter((l) => l.unidadeId === activeUnit);
  const [modal, setModal] = useState(null);
  const [etapaModal, setEtapaModal] = useState(null); // {} = nova | objeto = editar
  const [drag, setDrag] = useState(null);
  const [busca, setBusca] = useState("");
  const [leadExcluir, setLeadExcluir] = useState(null); // lead aguardando confirmação de exclusão
  const [perderLead, setPerderLead] = useState(null);
  const [motivoPerda, setMotivoPerda] = useState(MOTIVOS_PERDA[0]);
  const [agrupar, setAgrupar] = useState("servico");

  // Gestão comercial: alertas, desempenho e leads perdidos (lib/crmGestao.js).
  const hoje = hojeBRT();
  const atendimentosDaUnidade = crm.atendimentos.filter((a) => a.unidade_id === activeUnit);
  const comResponsavel = new Set(atendimentosDaUnidade.map((a) => a.lead_id));
  const responsavelPorLead = Object.fromEntries(atendimentosDaUnidade.map((a) => [a.lead_id, a.responsavel_nome]));
  const responsaveisConhecidos = crmApi.configured && !carregandoAtendimentos && !erroAtendimentos;
  const alertas = alertasDeLeads(leads, { hoje, comResponsavel });
  if (!responsaveisConhecidos) { alertas.total -= alertas.semResponsavel.length; alertas.semResponsavel = []; }
  const desempenho = desempenhoComercial(leads, { agrupar, responsavelDe: (l) => responsavelPorLead[l.id] });
  const perdidos = leads.filter((l) => l.perdido);
  const motivosPerda = motivosDePerda(leads);
  const exportarDesempenho = () => baixarCSV(`crm-desempenho-${agrupar}-${hojeArquivo()}`, [
    { titulo: AGRUPAMENTOS.find((g) => g.id === agrupar)?.label || "Grupo", valor: (g) => g.chave },
    { titulo: "Leads", valor: (g) => g.total }, { titulo: "Ganhos", valor: (g) => g.ganhos }, { titulo: "Perdidos", valor: (g) => g.perdidos },
    { titulo: "Em aberto", valor: (g) => g.abertos }, { titulo: "Conversão (%)", valor: (g) => g.conversaoPct },
    { titulo: "Receita conquistada", valor: (g) => g.valorGanho, tipo: "dinheiro" }, { titulo: "Pipeline ponderado", valor: (g) => g.pipeline, tipo: "dinheiro" },
  ], desempenho);

  // Remove o lead do funil. Leads persistem via useSync("leads"), então o filtro
  // já grava — serve pra limpar um lead cadastrado errado (ex.: sem o valor do
  // consumo). Não mexe em cliente já criado: converter é outra ação.
  const removerLead = (l) => {
    setLeads((ls) => ls.filter((x) => x.id !== l.id));
    setLeadExcluir(null);
  };

  // Busca local do funil: filtra os cards por nome, empresa, e-mail, telefone ou
  // interesse, sem mexer nos KPIs (que seguem contando todos os leads).
  const qLead = busca.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const leadsVivos = leads.filter((l) => !l.perdido);
  const leadsExib = qLead
    ? leadsVivos.filter((l) => `${l.nome || ""} ${l.empresa || ""} ${l.email || ""} ${l.tel || ""} ${l.interesse || ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(qLead))
    : leadsVivos;

  const totalPipeline = leads
    .filter((l) => l.etapa !== "fechado" && !l.perdido)
    .reduce((s, l) => s + (l.valor * l.prob) / 100, 0);

  const fechados = leads.filter((l) => l.etapa === "fechado");
  // Origem com mais leads (antes o card mostrava "Instagram" fixo).
  const origemCampea = Object.entries(leads.reduce((m, l) => {
    if (l.origem) m[l.origem] = (m[l.origem] || 0) + 1;
    return m;
  }, {})).sort((a, b) => b[1] - a[1])[0] || null;
  const taxa = leads.length > 0 ? Math.round((fechados.length / leads.length) * 100) : 0;

  const onDrop = async (etapa) => {
    if (!drag || movendoLead) return;
    const id = drag;
    const unidadeId = activeUnit;
    setDrag(null); setErroMovimento(''); setMovendoLead(id);
    try {
      // Quem puxou para Em Contato passa a ser o responsável, sem roubar
      // um atendimento já assumido e sem alterar a etapa se o banco recusar.
      if (etapa === 'contato' && !crm.atendimentos.some(a => a.unidade_id === unidadeId && a.lead_id === id)) {
        await registrarAtendimento('assumir', {}, id);
      }
      if (unidadeRef.current === unidadeId) setLeads(ls => ls.map(l => l.id === id && l.unidadeId === unidadeId ? { ...l, etapa } : l));
    } catch (e) { if (unidadeRef.current === unidadeId) setErroMovimento(e.message); }
    finally { setMovendoLead(null); }
  };

  const addOrigem = (nome) => {
    const n = nome.trim();
    if (n && !origens.includes(n)) setOrigens((os) => [...os, n]);
  };

  const saveEtapa = (dados) => {
    if (dados.id) {
      setEtapas((es) => es.map((e) => (e.id === dados.id ? { ...e, ...dados } : e)));
    } else {
      setEtapas((es) => [...es, { ...dados, id: "et" + Date.now() }]);
    }
    setEtapaModal(null);
  };

  const removeEtapa = (id) => {
    const restantes = etapas.filter((e) => e.id !== id);
    if (restantes.length === 0) return; // nunca deixar o funil vazio
    const destino = restantes[0].id;
    setLeads((ls) => ls.map((l) => (l.etapa === id ? { ...l, etapa: destino } : l)));
    setEtapas(restantes);
    setEtapaModal(null);
  };

  return (
    <div>
      <PageHead
        title="CRM · Funil de leads"
        sub="Transforme interessados em contratos. Leads do formulário do site entram sozinhos; os de Instagram, WhatsApp e outras origens são cadastrados aqui."
        action={
          <Btn onClick={() => setModal({})}>
            <Plus size={16} /> Novo lead
          </Btn>
        }
      />

      {erroAtendimentos && <div role="alert" style={{ color: C.red, marginBottom: 16 }}>Não foi possível atualizar responsáveis e retornos: {erroAtendimentos}</div>}
      {erroMovimento && <div role="alert" style={{ color: C.red, marginBottom: 16 }}>{erroMovimento}</div>}

      {/* Resumo do funil */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))",
          gap: 16,
          marginBottom: 20,
        }}
      >
        <Card>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 6 }}>Pipeline ponderado</div>
          <div style={{ fontFamily: serif, fontSize: 26, color: C.cafe }}>{fmt(totalPipeline)}</div>
          <div style={{ fontSize: 12, color: C.text3, marginTop: 4 }}>
            {leads.filter((l) => l.etapa !== "fechado" && !l.perdido).length} leads em aberto
          </div>
        </Card>
        <Card>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 6 }}>Taxa de conversão</div>
          <div style={{ fontFamily: serif, fontSize: 26, color: C.green }}>{taxa}%</div>
          <div style={{ fontSize: 12, color: C.text3, marginTop: 4 }}>
            {fechados.length} fechados de {leads.length}
          </div>
        </Card>
        <Card>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 6 }}>Receita conquistada</div>
          <div style={{ fontFamily: serif, fontSize: 26, color: C.teal }}>
            {fmt(fechados.reduce((s, l) => s + l.valor, 0))}
          </div>
          <div style={{ fontSize: 12, color: C.text3, marginTop: 4 }}>leads fechados</div>
        </Card>
        <Card>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 6 }}>Origem campeã</div>
          <div style={{ fontFamily: serif, fontSize: 22, color: C.text }}>{origemCampea ? origemCampea[0] : "—"}</div>
          <div style={{ fontSize: 12, color: C.text3, marginTop: 4 }}>
            {origemCampea ? `${origemCampea[1]} lead${origemCampea[1] > 1 ? "s" : ""}` : "sem leads ainda"}
          </div>
        </Card>
      </div>

      {/* Atenção comercial e desempenho (auditoria 30/12, seção 12) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginBottom: 20 }}>
        <Card>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}><AlertTriangle size={16} color={alertas.total ? C.amber : C.text4} /> Atenção Comercial</div>
            <Badge color={alertas.total ? C.amber : C.green}>{alertas.total ? `${alertas.total} alerta${alertas.total > 1 ? "s" : ""}` : "Tudo em dia"}</Badge>
          </div>
          {alertas.total === 0 && <div style={{ fontSize: 13, color: C.text3 }}>Nenhum lead parado, sem responsável ou com proposta vencida.</div>}
          {[
            ["Sem responsável", alertas.semResponsavel, C.red, false, "Assuma o atendimento em “Ver atendimento”."],
            ["Sem contato há 3 dias ou mais", alertas.semContato, C.red, true, ""],
            ["Retorno atrasado", alertas.retornoAtrasado, C.red, true, ""],
            ["Proposta vencida", alertas.propostaVencida, C.red, true, ""],
            ["Proposta vence em até 3 dias", alertas.propostaVencendo, C.amber, true, ""],
          ].filter(([, itens]) => itens.length).map(([titulo, itens, cor, comDias, dica]) => (
            <div key={titulo} style={{ padding: "8px 0", borderTop: `1px solid ${C.border2}` }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: cor }}>{titulo} ({itens.length})</div>
              <div style={{ fontSize: 12.5, color: C.text2, marginTop: 2 }}>
                {itens.slice(0, 4).map((x) => `${x.lead.nome}${comDias && x.dias != null ? ` (${x.dias} d)` : ""}`).join(" · ")}{itens.length > 4 ? ` · +${itens.length - 4}` : ""}
              </div>
              {dica && <div style={{ fontSize: 11.5, color: C.text4, marginTop: 2 }}>{dica}</div>}
            </div>
          ))}
        </Card>
        <Card>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Desempenho Comercial</div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {AGRUPAMENTOS.map((g) => (
                <button key={g.id} type="button" onClick={() => setAgrupar(g.id)} className="cw-btn" aria-pressed={agrupar === g.id}
                  style={{ padding: "4px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: `1px solid ${agrupar === g.id ? C.cafe : C.border}`, background: agrupar === g.id ? C.cafe : C.white, color: agrupar === g.id ? "#fff" : C.text2 }}>{g.label}</button>
              ))}
              <button type="button" disabled={!desempenho.length} onClick={exportarDesempenho} className="cw-btn" title="Exportar para Excel (CSV)" aria-label="Exportar desempenho para Excel"
                style={{ padding: "4px 8px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.white, color: C.text2, opacity: desempenho.length ? 1 : 0.5 }}><Download size={14} /></button>
            </div>
          </div>
          {desempenho.length === 0 ? <div style={{ fontSize: 13, color: C.text3 }}>Sem leads ainda.</div> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead><tr style={{ color: C.text3, textAlign: "right" }}>
                  <th style={{ textAlign: "left", padding: "4px 6px 6px 0", fontWeight: 600 }}>{AGRUPAMENTOS.find((g) => g.id === agrupar)?.label}</th>
                  <th style={{ padding: "4px 6px", fontWeight: 600 }}>Leads</th><th style={{ padding: "4px 6px", fontWeight: 600 }}>Ganhos</th><th style={{ padding: "4px 6px", fontWeight: 600 }}>Perdidos</th><th style={{ padding: "4px 6px", fontWeight: 600 }}>Conversão</th><th style={{ padding: "4px 0 4px 6px", fontWeight: 600 }}>Receita</th>
                </tr></thead>
                <tbody>{desempenho.map((g) => (
                  <tr key={g.chave} style={{ borderTop: `1px solid ${C.border2}`, textAlign: "right" }}>
                    <td style={{ textAlign: "left", padding: "6px 6px 6px 0", color: C.text }}>{g.chave}</td>
                    <td style={{ padding: "6px" }}>{g.total}</td><td style={{ padding: "6px", color: C.green }}>{g.ganhos}</td><td style={{ padding: "6px", color: g.perdidos ? C.red : C.text3 }}>{g.perdidos}</td>
                    <td style={{ padding: "6px", fontWeight: 600 }}>{g.conversaoPct}%</td><td style={{ padding: "6px 0 6px 6px" }}>{fmtShort(g.valorGanho)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {motivosPerda.length > 0 && <div style={{ fontSize: 12, color: C.text3, marginTop: 10 }}>Motivos de perda: {motivosPerda.map((m) => `${m.motivo} (${m.n})`).join(" · ")}</div>}
        </Card>
      </div>

      <div style={{ position: "relative", display: "flex", alignItems: "center", maxWidth: 360, marginBottom: 14 }}>
        <SearchIcon size={15} style={{ position: "absolute", left: 10, color: C.text4, pointerEvents: "none" }} />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar lead por nome, empresa ou e-mail…" style={{ ...inp, paddingLeft: 32 }} />
      </div>
      {/* Kanban */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${etapas.length + 1}, minmax(220px, 1fr))`,
          gap: 12,
          overflowX: "auto",
          paddingBottom: 8,
        }}
      >
        {etapas.map((e) => {
          const leadsEtapa = leadsExib.filter((l) => l.etapa === e.id);
          const valorEtapa = leadsEtapa.reduce((s, l) => s + l.valor, 0);
          return (
            <div
              key={e.id}
              onDragOver={(ev) => ev.preventDefault()}
              onDrop={() => onDrop(e.id)}
              style={{ background: C.cream2, borderRadius: 14, padding: 12, minHeight: 280 }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                  paddingBottom: 10,
                  borderBottom: `2px solid ${e.cor}`,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: serif, fontSize: 15, color: C.text, fontWeight: 500 }}>
                    {e.label}
                  </div>
                  <div style={{ fontSize: 11, color: C.text3 }}>{fmtShort(valorEtapa)}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    onClick={() => setEtapaModal(e)}
                    title="Editar fase"
                    style={{ color: C.text4, display: "grid", placeItems: "center", padding: 2 }}
                    className="cw-btn"
                  >
                    <Settings2 size={14} />
                  </button>
                  <span
                    style={{
                      background: e.cor,
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 700,
                      minWidth: 22,
                      height: 22,
                      padding: "0 6px",
                      borderRadius: 11,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    {leadsEtapa.length}
                  </span>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {leadsEtapa.map((l) => {
                  const OI = origemIcon(l.origem);
                  const oc = origemCor(l.origem);
                  const atendimento = crm.atendimentos.find(a => a.unidade_id === activeUnit && a.lead_id === l.id);
                  const retorno = crm.retornos.find(r => r.unidade_id === activeUnit && r.lead_id === l.id && ['agendado','processando','enviado','erro'].includes(r.status));
                  return (
                    <div
                      key={l.id}
                      draggable={!movendoLead}
                      onDragStart={() => setDrag(l.id)}
                      style={{
                        background: "#fff",
                        border: `1px solid ${C.border2}`,
                        borderRadius: 12,
                        padding: 12,
                        cursor: "grab",
                        transition: "all .15s",
                        opacity: drag === l.id ? 0.5 : 1,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{l.nome}</div>
                          {l.empresa && (
                            <div style={{ fontSize: 11, color: C.text4 }}>{l.empresa}</div>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          <div
                            title={l.origem}
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 6,
                              background: `${oc}1a`,
                              display: "grid",
                              placeItems: "center",
                            }}
                          >
                            <OI size={12} color={oc} />
                          </div>
                          <button
                            type="button"
                            onMouseDown={(ev) => ev.stopPropagation()}
                            onClick={() => setLeadExcluir(l)}
                            title="Excluir lead"
                            aria-label={`Excluir lead ${l.nome}`}
                            className="cw-btn"
                            style={{ color: C.text4, display: "grid", placeItems: "center", padding: 2 }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: C.text3, marginBottom: 8 }}>{l.interesse}</div>
                      {l.etapa !== "fechado" && (() => {
                        const ult = ultimoContatoDe(l);
                        const dias = ult ? diasEntre(ult, hoje) : null;
                        const prop = l.propostaValidade ? diasEntre(hoje, l.propostaValidade) : null;
                        const retorno = l.proximoContato ? `${String(l.proximoContato).slice(8, 10)}/${String(l.proximoContato).slice(5, 7)}` : "";
                        if (dias == null && prop == null && !retorno) return null;
                        return (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                            {dias != null && <Badge color={dias >= 3 ? C.red : C.text3}>{dias === 0 ? "Contato hoje" : `Último contato há ${dias} d`}</Badge>}
                            {prop != null && <Badge color={prop < 0 ? C.red : prop <= 3 ? C.amber : C.teal}>{prop < 0 ? `Proposta venceu há ${-prop} d` : prop === 0 ? "Proposta vence hoje" : `Proposta vale por ${prop} d`}{l.propostaValor > 0 ? ` · ${fmtShort(l.propostaValor)}` : ""}</Badge>}
                            {retorno && <Badge color={l.proximoContato < hoje ? C.red : C.teal}>Retornar em {retorno}</Badge>}
                          </div>
                        );
                      })()}
                      <div style={{ fontSize: 11.5, color: C.text3, marginBottom: 8 }}>{carregandoAtendimentos ? 'Carregando responsável…' : atendimento ? `Atendimento: ${atendimento.responsavel_nome}` : 'Sem responsável'}</div>
                      {retorno && <div style={{ fontSize: 11.5, color: retorno.status === 'erro' || new Date(retorno.agendado_para) < new Date() ? C.red : C.teal, marginBottom: 8 }}>Retorno: {dataAtendimento(retorno.agendado_para)}{retorno.status === 'erro' ? ' · lembrete com falha' : ''}</div>}
                      <Btn variant="ghost" disabled={carregandoAtendimentos || !!erroAtendimentos} style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }} onClick={() => setLeadAtendido(l)}>Ver atendimento</Btn>
                      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                        <Btn variant="ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setLeads((ls) => ls.map((x) => (x.id === l.id ? registrarContato(x, new Date().toISOString()) : x)))}><Phone size={13} /> Registrar contato</Btn>
                        {l.etapa !== "fechado" && <Btn variant="ghost" style={{ justifyContent: "center" }} onClick={() => { setMotivoPerda(MOTIVOS_PERDA[0]); setPerderLead(l); }}><XCircle size={13} /> Perdido</Btn>}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: 12,
                        }}
                      >
                        <span style={{ color: C.cafe, fontWeight: 600 }}>{fmtShort(l.valor)}</span>
                        <Badge color={l.prob >= 70 ? C.green : l.prob >= 40 ? C.amber : C.text3}>
                          {l.prob}%
                        </Badge>
                      </div>
                      {l.etapa !== "fechado" && (
                        <>
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={() => converterEmCliente(l)}
                            disabled={convertendo === l.id}
                            title="Cria o cliente, vincula a unidade e fecha o lead"
                            style={{ width: "100%", marginTop: 10, padding: "7px 0", borderRadius: 9, border: `1px solid ${C.teal}`, background: C.tealPale, color: C.teal, fontSize: 12, fontWeight: 600, cursor: convertendo === l.id ? "default" : "pointer", opacity: convertendo === l.id ? 0.6 : 1 }}
                          >
                            {convertendo === l.id ? "Criando cliente…" : "+ Converter em cliente"}
                          </button>
                          {erroConversao?.id === l.id && (
                            <div role="alert" style={{ marginTop: 6, fontSize: 11.5, color: C.red, background: C.redPale, borderRadius: 8, padding: "6px 8px", lineHeight: 1.4 }}>
                              {erroConversao.mensagem}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {leadsEtapa.length === 0 && (
                  <div
                    style={{
                      padding: 16,
                      textAlign: "center",
                      fontSize: 12,
                      color: C.text4,
                      border: `2px dashed ${C.border2}`,
                      borderRadius: 10,
                    }}
                  >
                    Arraste leads pra cá
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Coluna: adicionar nova fase */}
        <button
          onClick={() => setEtapaModal({})}
          className="cw-btn"
          style={{
            background: "transparent",
            border: `2px dashed ${C.cafeLine}`,
            borderRadius: 14,
            minHeight: 280,
            color: C.cafe,
            fontFamily: sans,
            fontSize: 14,
            fontWeight: 600,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <Plus size={22} />
          Nova fase
        </button>
      </div>
      <div style={{ marginTop: 10, fontSize: 12, color: C.text3, fontStyle: "italic" }}>
        💡 Arraste os cards entre as colunas para mover leads. Use o ⚙ para renomear/recolorir uma fase.
      </div>

      {perdidos.length > 0 && (
        <Card style={{ marginTop: 16 }}>
          <details>
            <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Leads perdidos ({perdidos.length})</summary>
            <div style={{ marginTop: 10 }}>
              {perdidos.map((l) => (
                <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.border2}`, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{l.nome}{l.empresa ? ` · ${l.empresa}` : ""}</div>
                    <div style={{ fontSize: 12, color: C.text3 }}>{rotuloServico(servicoDoLead(l))} · {l.perdido.motivo}</div>
                  </div>
                  <Btn variant="ghost" onClick={() => setLeads((ls) => ls.map((x) => (x.id === l.id ? reabrirLead(x) : x)))}><RotateCcw size={13} /> Reabrir</Btn>
                </div>
              ))}
            </div>
          </details>
        </Card>
      )}

      {perderLead && (
        <Modal title={`Marcar como perdido · ${perderLead.nome}`} onClose={() => setPerderLead(null)} maxWidth={440}>
          <Field label="Motivo da perda">
            <select value={motivoPerda} onChange={(e) => setMotivoPerda(e.target.value)} style={inp}>
              {MOTIVOS_PERDA.map((m) => <option key={m}>{m}</option>)}
            </select>
          </Field>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 12 }}>O lead sai do funil, mas o histórico fica guardado em “Leads perdidos” e pode ser reaberto.</div>
          <Btn style={{ width: "100%", justifyContent: "center" }} onClick={() => { setLeads((ls) => ls.map((x) => (x.id === perderLead.id ? marcarPerdido(x, motivoPerda, new Date().toISOString()) : x))); setPerderLead(null); }}>Marcar como perdido</Btn>
        </Modal>
      )}

      {modal && (
        <Modal title="Novo lead" onClose={() => setModal(null)} maxWidth={480}>
          <NovoLead
            etapas={etapas}
            origens={origens}
            onAddOrigem={addOrigem}
            onSave={(novo) => {
              setLeads((ls) => [
                ...ls,
                { id: "l" + Date.now(), unidadeId: activeUnit, ...novo, propostaValor: novo.propostaValor === "" ? undefined : Number(novo.propostaValor), desde: "Agora", criadoEm: new Date().toISOString(), primeiroContatoEm: new Date().toISOString(), ultimoContatoEm: new Date().toISOString() },
              ]);
              setModal(null);
            }}
          />
        </Modal>
      )}

      {leadAtendido && <Modal title={`Atendimento · ${leadAtendido.nome}`} onClose={() => setLeadAtendido(null)} maxWidth={560}>
        <AtendimentoLead key={`${activeUnit}:${leadAtendido.id}`} lead={leadAtendido}
          atendimento={crm.atendimentos.find(a => a.unidade_id === activeUnit && a.lead_id === leadAtendido.id)}
          comentarios={crm.comentarios.filter(c => c.unidade_id === activeUnit && c.lead_id === leadAtendido.id)}
          retornos={crm.retornos.filter(r => r.unidade_id === activeUnit && r.lead_id === leadAtendido.id)}
          onRegistrar={registrarAtendimento} demo={!crmApi.configured} />
      </Modal>}

      {etapaModal && (
        <Modal
          title={etapaModal.id ? "Editar fase do funil" : "Nova fase do funil"}
          onClose={() => setEtapaModal(null)}
        >
          <EtapaForm
            etapa={etapaModal}
            podeExcluir={etapas.length > 1}
            onSave={saveEtapa}
            onDelete={() => removeEtapa(etapaModal.id)}
          />
        </Modal>
      )}

      {leadExcluir && (
        <Modal title="Excluir lead" onClose={() => setLeadExcluir(null)} maxWidth={380}>
          <div style={{ padding: "4px 0" }}>
            <div style={{ fontSize: 14, color: C.text2, lineHeight: 1.5, marginBottom: 16 }}>
              Excluir o lead <b>{leadExcluir.nome}</b>{leadExcluir.empresa ? ` (${leadExcluir.empresa})` : ""} do funil? Essa ação não pode ser desfeita.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setLeadExcluir(null)}>Cancelar</Btn>
              <Btn style={{ flex: 1, justifyContent: "center", background: C.red, borderColor: C.red }} onClick={() => removerLead(leadExcluir)}>
                <Trash2 size={16} /> Excluir
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {convertido && (
        <Modal title="Lead convertido ✓" onClose={() => setConvertido(null)} maxWidth={400}>
          <div style={{ textAlign: "center", padding: "6px 0" }}>
            <CheckCircle2 size={44} color={C.green} />
            <div style={{ fontFamily: serif, fontSize: 18, marginTop: 10 }}>{convertido.cliente?.nome}</div>
            <div style={{ fontSize: 13, color: C.text3, marginTop: 4, marginBottom: 16 }}>
              Cliente criado em <b>{unidadeAtiva?.nome}</b> · plano <b>{convertido.cliente?.plano}</b>. O lead foi marcado como <b>fechado</b>.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => { setConvertido(null); go && go("clientes"); }}>Ver cliente</Btn>
              <Btn style={{ flex: 1, justifyContent: "center" }} onClick={() => { setConvertido(null); go && go("cobrancas"); }}>Criar cobrança</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NovoLead({ etapas, origens, onAddOrigem, onSave }) {
  const [f, setF] = useState({
    nome: "",
    empresa: "",
    tel: "",
    email: "",
    origem: origens[0] || "Site",
    interesse: "",
    servico: "",
    proximoContato: "",
    propostaValor: "",
    propostaValidade: "",
    unidade: UNIDADES[0]?.nome || "",
    etapa: etapas[0]?.id || "novo",
    valor: 0,
    prob: 20,
    obs: "",
  });
  const [addingOrigem, setAddingOrigem] = useState(false);
  const [novaOrigem, setNovaOrigem] = useState("");

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const confirmarOrigem = () => {
    const n = novaOrigem.trim();
    if (!n) return;
    onAddOrigem(n);
    setF((prev) => ({ ...prev, origem: n }));
    setNovaOrigem("");
    setAddingOrigem(false);
  };

  const row = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 };

  return (
    <>
      <Field label="Nome">
        <input value={f.nome} onChange={set("nome")} style={inp} placeholder="Nome completo" />
      </Field>

      <div style={row}>
        <Field label="Empresa">
          <input value={f.empresa} onChange={set("empresa")} style={inp} placeholder="Empresa (opcional)" />
        </Field>
        <Field label="Telefone">
          <input value={f.tel} onChange={set("tel")} style={inp} placeholder="(31) 99999-9999" />
        </Field>
      </div>

      <Field label="E-mail">
        <input type="email" value={f.email} onChange={set("email")} style={inp} placeholder="email@empresa.com" />
      </Field>

      <Field label="Origem">
        {!addingOrigem ? (
          <div style={{ display: "flex", gap: 8 }}>
            <select value={f.origem} onChange={set("origem")} style={{ ...inp, flex: 1 }}>
              {origens.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
            <Btn
              variant="soft"
              type="button"
              onClick={() => setAddingOrigem(true)}
              title="Adicionar nova origem"
              style={{ padding: "0 14px" }}
            >
              <Plus size={16} />
            </Btn>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <input
              autoFocus
              value={novaOrigem}
              onChange={(e) => setNovaOrigem(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && confirmarOrigem()}
              style={{ ...inp, flex: 1 }}
              placeholder="Nova origem (ex: Feira, Parceria)"
            />
            <Btn variant="teal" type="button" onClick={confirmarOrigem} style={{ padding: "0 14px" }}>
              <Check size={16} />
            </Btn>
          </div>
        )}
      </Field>

      <Field label="Interesse">
        <input value={f.interesse} onChange={set("interesse")} style={inp} placeholder="Ex: Sala Privativa" />
      </Field>

      <div style={row}>
        <Field label="Serviço de interesse">
          <select value={f.servico} onChange={set("servico")} style={inp}>
            <option value="">Deduzir do texto acima</option>
            {SERVICOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Próximo contato">
          <input type="date" value={f.proximoContato} onChange={set("proximoContato")} style={inp} />
        </Field>
      </div>

      <div style={row}>
        <Field label="Valor da proposta (R$)">
          <input type="number" min="0" value={f.propostaValor} onChange={set("propostaValor")} style={inp} placeholder="Opcional" />
        </Field>
        <Field label="Validade da proposta">
          <input type="date" value={f.propostaValidade} onChange={set("propostaValidade")} style={inp} />
        </Field>
      </div>

      <div style={row}>
        <Field label="Unidade">
          <select value={f.unidade} onChange={set("unidade")} style={inp}>
            {UNIDADES.map((u) => (
              <option key={u.id}>{u.nome}</option>
            ))}
          </select>
        </Field>
        <Field label="Etapa do funil">
          <select value={f.etapa} onChange={set("etapa")} style={inp}>
            {etapas.map((e) => (
              <option key={e.id} value={e.id}>{e.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <div style={row}>
        <Field label="Valor estimado (R$)">
          <input type="number" min="0" value={f.valor} onChange={(e) => setF({ ...f, valor: +e.target.value })} style={inp} />
        </Field>
        <Field label="Probabilidade (%)">
          <input
            type="number"
            min="0"
            max="100"
            value={f.prob}
            onChange={(e) => setF({ ...f, prob: Math.max(0, Math.min(100, +e.target.value)) })}
            style={inp}
          />
        </Field>
      </div>

      <Field label="Observações">
        <textarea
          value={f.obs}
          onChange={set("obs")}
          rows={3}
          style={{ ...inp, resize: "vertical", minHeight: 64 }}
          placeholder="Anotações sobre o lead, próximo contato, etc."
        />
      </Field>

      <Btn
        style={{ width: "100%", justifyContent: "center", marginTop: 6 }}
        onClick={() => f.nome.trim() && onSave(f)}
      >
        Adicionar lead
      </Btn>
    </>
  );
}

function EtapaForm({ etapa, podeExcluir, onSave, onDelete }) {
  const [label, setLabel] = useState(etapa.label || "");
  const [cor, setCor] = useState(etapa.cor || PALETA[0]);

  return (
    <>
      <Field label="Nome da fase">
        <input
          autoFocus
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && label.trim() && onSave({ id: etapa.id, label: label.trim(), cor })}
          style={inp}
          placeholder="Ex: Negociação, Onboarding..."
        />
      </Field>

      <Field label="Cor">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {PALETA.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCor(c)}
              aria-label={c}
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: c,
                border: cor === c ? `3px solid ${C.text}` : `1px solid ${C.border}`,
                display: "grid",
                placeItems: "center",
              }}
            >
              {cor === c && <Check size={14} color="#fff" />}
            </button>
          ))}
        </div>
      </Field>

      <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
        {etapa.id && podeExcluir && (
          <Btn variant="ghost" type="button" onClick={onDelete} style={{ color: C.red, borderColor: C.redPale }}>
            <Trash2 size={16} /> Excluir
          </Btn>
        )}
        <Btn
          style={{ flex: 1, justifyContent: "center" }}
          onClick={() => label.trim() && onSave({ id: etapa.id, label: label.trim(), cor })}
        >
          {etapa.id ? "Salvar fase" : "Criar fase"}
        </Btn>
      </div>
      {etapa.id && !podeExcluir && (
        <div style={{ fontSize: 11, color: C.text4, marginTop: 8, textAlign: "center" }}>
          O funil precisa ter ao menos uma fase.
        </div>
      )}
    </>
  );
}
