import { useEffect, useState } from "react";
import { MessageSquare, Phone, ExternalLink, CheckCircle2, Clock, AlertTriangle } from "lucide-react";
import { Card, Badge, Btn, Modal, Field, Empty } from "../components/ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { COBRANCA_TEMPLATE_DEFAULT } from "../lib/store.jsx";
import { resumoRecebiveis, hojeSP } from "../lib/financeiro.js";
import { hojeBRT } from "../lib/recebimentosOnline.js";
import {
  GRUPOS_CENTRAL, brDeISO, cobrancasAVencer, cobrancasEmAtraso, itemDaCentral, montarCentral,
} from "../lib/inadimplencia.js";
import { asaasApi } from "../lib/asaasApi.js";
import { fetchCobrancaContatosDb, inserirCobrancaContatoDb } from "../lib/supabaseDb.js";

// ============================================================================
// Central de Cobranças — a fila do dia do financeiro.
// Junta num lugar só o que precisa de contato: vence hoje, venceu ontem,
// atrasados e próximos 7 dias, tanto dos lançamentos quanto das cobranças do
// Asaas. Quem prometeu pagar numa data futura sai da fila até a data chegar;
// promessa vencida sobe para o topo. Nada é enviado sozinho: o contato é
// humano (WhatsApp, ligação) e fica registrado com quem fez e quando.
// ============================================================================

const CANAIS = ["Ligação", "WhatsApp", "E-mail", "Presencial", "Outro"];
// enum da tabela cobranca_contatos ↔ rótulo da tela
const CANAL_PARA_BANCO = { "Ligação": "telefone", WhatsApp: "whatsapp", "E-mail": "email", Presencial: "outro", Outro: "outro" };
const CANAL_DO_BANCO = { telefone: "Ligação", whatsapp: "WhatsApp", email: "E-mail", outro: "Outro" };
const LEMBRETE = "Olá {cliente}! Passando para lembrar que {descricao} — {valor} vence em {vencimento}. Qualquer dúvida, é só chamar. Obrigado!";
const CORES = { hoje: C.amber, ontem: "#e08a00", atrasados: C.red, proximos: C.teal, emPromessa: C.green };

const dataBRT = (iso) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : "");
const soDigitos = (s) => String(s || "").replace(/\D/g, "");

export default function CentralCobrancas({ clientes = [], lancamentos = [], store, activeUnit }) {
  const hoje = hojeBRT();
  const [contatosDb, setContatosDb] = useState([]);
  const [registrar, setRegistrar] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [filtroGrupo, setFiltroGrupo] = useState("todos");

  const cobrancas = store.cobrancasDe ? store.cobrancasDe(activeUnit) : [];
  const nomeUsuario = store.meuPerfil?.nome || "";

  useEffect(() => {
    let vivo = true;
    if (asaasApi.configured) fetchCobrancaContatosDb().then((rows) => { if (vivo) setContatosDb(rows || []); });
    return () => { vivo = false; };
  }, [activeUnit]);

  // contatos das cobranças do Asaas, por cobrança
  const contatosAsaas = {};
  for (const x of contatosDb) {
    (contatosAsaas[x.cobranca_id] ||= []).push({
      data: brDeISO(dataBRT(x.criado_em)), canal: CANAL_DO_BANCO[x.canal] || "Outro", obs: x.obs || "", promessaAte: x.promessa_ate || null, por: x.por_nome || "",
    });
  }

  const nomeCli = (l) => l.clienteNome || clientes.find((c) => c.id === l.clienteId)?.nome || "— sem cliente —";
  const isoDeVenc = (v) => `${v.ano}-${String(v.mes + 1).padStart(2, "0")}-${String(v.dia).padStart(2, "0")}`;

  const doLancamento = resumoRecebiveis(lancamentos, hojeSP()).itens
    .filter((x) => x.classe === "vencido" || x.classe === "a_vencer")
    .map((x) => itemDaCentral({
      chave: `l:${x.l.id}`, origem: "lancamento", cliente: nomeCli(x.l), descricao: x.l.descricao || "", valor: x.saldo,
      vencimento: isoDeVenc(x.venc), contatos: x.l.cobrancas || [], extra: { l: x.l },
    }, hoje));
  const doAsaas = [...cobrancasEmAtraso(cobrancas, lancamentos, hoje).map((x) => x.c), ...cobrancasAVencer(cobrancas, lancamentos, hoje, 7).map((x) => x.c)]
    .map((c) => itemDaCentral({
      chave: `a:${c.id}`, origem: "asaas", cliente: c.cliente, descricao: c.descricao || "Cobrança", valor: c.valor,
      vencimento: c.vencimento, contatos: contatosAsaas[c.id] || [], extra: { c },
    }, hoje));
  const central = montarCentral([...doLancamento, ...doAsaas]);
  const totalFila = GRUPOS_CENTRAL.reduce((s, g) => s + central[g.id].itens.length, 0);
  const totalValor = GRUPOS_CENTRAL.reduce((s, g) => s + central[g.id].total, 0);

  // ---- ações ---------------------------------------------------------------
  const telefoneDe = (it) => {
    if (it.origem === "lancamento") return clientes.find((c) => c.id === it.l.clienteId)?.telefone;
    const doc = soDigitos(it.c.documento), em = String(it.c.email || "").toLowerCase();
    return clientes.find((c) => (doc && soDigitos(c.documento) === doc) || (em && String(c.email || "").toLowerCase() === em))?.telefone;
  };
  const mensagem = (it) => {
    const tpl = it.dias > 0 ? (store.cobrancaTemplate || COBRANCA_TEMPLATE_DEFAULT) : LEMBRETE;
    return tpl.replace(/\{cliente\}/g, it.cliente).replace(/\{descricao\}/g, it.descricao || "pendência").replace(/\{valor\}/g, fmt(it.valor))
      .replace(/\{vencimento\}/g, brDeISO(it.vencimento)).replace(/\{dias\}/g, String(Math.max(0, it.dias)));
  };
  const linkWhats = (it) => {
    const tel = soDigitos(telefoneDe(it));
    if (!tel) return null;
    return `https://wa.me/${tel.length <= 11 ? "55" + tel : tel}?text=${encodeURIComponent(mensagem(it))}`;
  };

  const gravarContato = async (it, { canal, obs, promessaAte }) => {
    if (it.origem === "lancamento") {
      store.updateLancamento(it.l.id, { cobrancas: [...(it.l.cobrancas || []), { data: brDeISO(hoje), canal, obs: obs || "", ...(promessaAte ? { promessaAte } : {}), por: nomeUsuario }] });
      return;
    }
    const novo = await inserirCobrancaContatoDb({
      unidadeId: activeUnit, cobrancaId: it.c.id, canal: CANAL_PARA_BANCO[canal] || "outro", obs, promessaAte, porNome: nomeUsuario,
    });
    if (novo) setContatosDb((l) => [...l, novo]);
  };
  const cobrarWhats = async (it) => {
    const link = linkWhats(it);
    if (!link) return;
    window.open(link, "_blank", "noopener");
    try { await gravarContato(it, { canal: "WhatsApp", obs: "", promessaAte: null }); } catch (e) { setAviso({ t: "erro", m: e.message }); }
  };
  const salvarRegistro = async ({ canal, obs, promessaAte }) => {
    try {
      await gravarContato(registrar, { canal, obs, promessaAte });
      setAviso({ t: "ok", m: promessaAte ? `Promessa de pagamento até ${brDeISO(promessaAte)} registrada.` : "Contato registrado." });
      setRegistrar(null);
    } catch (e) {
      setAviso({ t: "erro", m: e.message });
    }
  };

  // ---- tela ----------------------------------------------------------------
  const grupos = [...GRUPOS_CENTRAL, { id: "emPromessa", rotulo: "Com promessa de pagamento" }];
  const visiveis = filtroGrupo === "todos" ? grupos : grupos.filter((g) => g.id === filtroGrupo);

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Central de Cobranças</div>
        <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>
          A fila do dia: o que vence hoje, venceu ontem, está atrasado ou vence nos próximos 7 dias. Cobre pelo WhatsApp ou registre o contato; se o cliente prometer uma data, o título sai da fila até lá.
          O envio automático por e-mail (3 dias antes, no dia e 1, 7 e 15 dias depois) roda à parte, todo dia às 8h.
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 16 }}>
        {grupos.map((g) => (
          <Card key={g.id} onClick={() => setFiltroGrupo(filtroGrupo === g.id ? "todos" : g.id)} style={{ cursor: "pointer", borderLeft: `4px solid ${CORES[g.id]}`, outline: filtroGrupo === g.id ? `2px solid ${CORES[g.id]}` : "none" }}>
            <div style={{ fontSize: 12, color: C.text3 }}>{g.rotulo}</div>
            <div style={{ fontFamily: serif, fontSize: 21, color: central[g.id].itens.length ? CORES[g.id] : C.text4 }}>{fmt(central[g.id].total)}</div>
            <div style={{ fontSize: 11, color: C.text4 }}>{central[g.id].itens.length} título(s)</div>
          </Card>
        ))}
      </div>

      {aviso && (
        <div role={aviso.t === "erro" ? "alert" : "status"} style={{ fontSize: 12.5, color: aviso.t === "erro" ? C.red : C.green, marginBottom: 12 }}>{aviso.m}</div>
      )}

      {totalFila === 0 && central.emPromessa.itens.length === 0 ? (
        <Empty icon={CheckCircle2} title="Fila vazia" sub="Nada vence hoje, nada atrasado e nada nos próximos 7 dias. Quando houver, aparece aqui." />
      ) : visiveis.map((g) => {
        const itens = central[g.id].itens;
        if (!itens.length) return null;
        return (
          <Card key={g.id} style={{ padding: 0, overflow: "hidden", marginBottom: 14 }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: 13.5, color: CORES[g.id] }}>{g.rotulo} ({itens.length})</span>
              <span style={{ fontSize: 12.5, color: C.text3 }}>{fmt(central[g.id].total)}</span>
            </div>
            {itens.map((it) => <LinhaCentral key={it.chave} it={it} grupo={g.id} temTel={!!telefoneDe(it)} onWhats={() => cobrarWhats(it)} onRegistrar={() => setRegistrar(it)} />)}
          </Card>
        );
      })}

      {totalFila > 0 && <div style={{ fontSize: 11.5, color: C.text4, marginTop: 4 }}>Na fila: {totalFila} título(s) · {fmt(totalValor)}.</div>}

      {registrar && <RegistrarContatoModal it={registrar} onClose={() => setRegistrar(null)} onSave={salvarRegistro} hoje={hoje} />}
    </>
  );
}

function LinhaCentral({ it, grupo, temTel, onWhats, onRegistrar }) {
  const atraso = it.dias > 0 ? `${it.dias} dia(s) em atraso` : it.dias === 0 ? "vence hoje" : `vence em ${-it.dias} dia(s)`;
  const uc = it.ultimoContato;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 10, padding: "11px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{it.cliente}</span>
          {it.origem === "asaas" && <Badge color={C.teal}>Asaas</Badge>}
          {it.promessaQuebrada && <Badge color={C.red}><AlertTriangle size={11} /> Promessa vencida em {brDeISO(it.promessaAte)}</Badge>}
          {grupo === "emPromessa" && <Badge color={C.green}><Clock size={11} /> Prometeu pagar até {brDeISO(it.promessaAte)}</Badge>}
        </div>
        <div style={{ fontSize: 11.5, color: C.text3 }}>{it.descricao || "—"} · vence {brDeISO(it.vencimento)} · {atraso}</div>
        {uc && (
          <div style={{ fontSize: 10.5, color: C.text4, marginTop: 2 }}>
            Último contato: {uc.canal} · {uc.data}{uc.por ? ` · ${uc.por}` : ""}{uc.obs ? ` — ${uc.obs}` : ""}{it.contatos.length > 1 ? ` (${it.contatos.length}×)` : ""}
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
        <span style={{ fontFamily: serif, fontSize: 16, fontWeight: 700, marginRight: 8, color: it.dias > 0 ? C.red : C.text }}>{fmt(it.valor)}</span>
        {it.origem === "asaas" && it.c.invoiceUrl && (
          <a href={it.c.invoiceUrl} target="_blank" rel="noreferrer" className="cw-btn" title="Abrir link de pagamento" style={{ color: C.teal, padding: 5, display: "inline-flex" }}><ExternalLink size={15} /></a>
        )}
        <button onClick={onWhats} disabled={!temTel} className="cw-btn" title={temTel ? "Cobrar por WhatsApp (abre a conversa e registra)" : "Cliente sem telefone cadastrado"} style={{ color: temTel ? "#25863f" : C.text4, padding: 5, opacity: temTel ? 1 : 0.4 }}><MessageSquare size={15} /></button>
        <button onClick={onRegistrar} className="cw-btn" title="Registrar contato ou promessa de pagamento" style={{ color: C.cafe, padding: 5 }}><Phone size={15} /></button>
      </div>
    </div>
  );
}

function RegistrarContatoModal({ it, hoje, onClose, onSave }) {
  const [canal, setCanal] = useState("WhatsApp");
  const [obs, setObs] = useState("");
  const [promessa, setPromessa] = useState("");
  const [busy, setBusy] = useState(false);
  const invalida = promessa && promessa < hoje;
  const salvar = async () => {
    if (busy || invalida) return;
    setBusy(true);
    await onSave({ canal, obs: obs.trim(), promessaAte: promessa || null });
    setBusy(false);
  };
  return (
    <Modal title="Registrar contato" onClose={onClose} maxWidth={460}>
      <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 12 }}><b>{it.cliente}</b> · {it.descricao || "—"} · {fmt(it.valor)} · vence {brDeISO(it.vencimento)}</div>
      <Field label="Canal do contato">
        <select value={canal} onChange={(e) => setCanal(e.target.value)} style={inp}>{CANAIS.map((c) => <option key={c}>{c}</option>)}</select>
      </Field>
      <Field label="Observação (opcional)">
        <input value={obs} onChange={(e) => setObs(e.target.value)} style={inp} placeholder="Ex.: pediu o boleto de novo" maxLength={300} />
      </Field>
      <Field label="Prometeu pagar até (opcional)">
        <input type="date" min={hoje} value={promessa} onChange={(e) => setPromessa(e.target.value)} style={inp} aria-label="Data prometida para o pagamento" />
      </Field>
      {invalida && <div role="alert" style={{ fontSize: 12.5, color: C.red, marginBottom: 8 }}>A data prometida não pode ser anterior a hoje.</div>}
      {it.contatos.length > 0 && (
        <div style={{ marginBottom: 12, background: C.cream, borderRadius: 10, padding: 10, maxHeight: 130, overflowY: "auto" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.text3, marginBottom: 6 }}>HISTÓRICO ({it.contatos.length})</div>
          {it.contatos.slice().reverse().map((h, i) => (
            <div key={i} style={{ fontSize: 12, color: C.text2, padding: "2px 0" }}>
              {h.data} · <b>{h.canal}</b>{h.por ? ` · ${h.por}` : ""}{h.obs ? ` — ${h.obs}` : ""}{h.promessaAte ? ` · promessa até ${brDeISO(h.promessaAte)}` : ""}
            </div>
          ))}
        </div>
      )}
      <Btn style={{ width: "100%", justifyContent: "center", opacity: busy || invalida ? 0.6 : 1 }} onClick={salvar} disabled={busy || !!invalida}>{busy ? "Salvando…" : "Registrar"}</Btn>
    </Modal>
  );
}
