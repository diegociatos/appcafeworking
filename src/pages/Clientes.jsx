import { useState, useEffect } from "react";
import { validarEmailsCliente } from "../lib/contatosCliente.js";
import { clientesDuplicados, canonicoDoGrupo, docDoCliente } from "../lib/clientesDuplicados.js";
import { analisarDocumento, limparDocumento } from "../lib/documentoBr.js";
import { acharDuplicidade, grupoDoCliente } from "../lib/clientesGrupo.js";
import { confirmar } from "../lib/dialogos.js";
import {
  Plus, Users, Briefcase, ChevronRight, ChevronLeft, FileText,
  Building, Mail, Phone, FileCheck, PackageCheck,
  AlertCircle, MapPin, Edit3, Trash2, Search, X, Send, Smartphone, Clock, Download,
} from "lucide-react";
import { Card, Badge, Btn, PageHead, Empty, Modal, Field, ConfirmDialog } from "../components/ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { useStore, PERFIS } from "../lib/store.jsx";
import Ficha360Cliente from "../components/Ficha360Cliente.jsx";
import { baixarCSV, hojeArquivo } from "../lib/exportarTabela.js";
import { Paginacao } from "../components/TabelaUx.jsx";
import { usePersistente } from "../lib/usePersistente.js";
import { paginar } from "../lib/tabela.js";
import { listarClientes, ORDENS_CLIENTES } from "../lib/clientesLista.js";
import { buscarCnpj, buscarCep } from "../lib/lookup.js";
import { textoDesde } from "../lib/unidadeNome.js";
import { acessoClienteApi, situacaoAcesso } from "../lib/acessoClienteApi.js";
import { mensagemDe } from "../lib/erros.js";
import { supabaseConfigured } from "../lib/supabaseAuth.js";
import { fetchDocumentosAssinaturaDoCliente } from "../lib/supabaseDb.js";
import { TIPOS_DOCUMENTO } from "../lib/assinaturasApi.js";
import { abrirRegistroCorrespondencia } from "./Correspondencias.jsx";

// Quem envia o acesso ao app (a Edge Function confere de novo): admin, master e recepção.
const PERFIS_QUE_CONVIDAM = ["franqueador", "master", "recepcao"];
const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Correspondências do cliente: pelo vínculo (clienteId) ou, nos registros antigos
// sem vínculo, pelo nome na mesma unidade.
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const correspondenciasDoCliente = (lista, cli) => (lista || []).filter((c) => (c.clienteId
  ? c.clienteId === cli.id
  : c.unidadeId === cli.unidadeId && !!c.cliente && semAcento(c.cliente) === semAcento(cli.nome)));

export default function Clientes({ go }) {
  const { clientes, criarClienteConfirmado, atualizarClienteConfirmado, removeCliente, unidades, planosDe, perfil, correspondencias, lancamentos, gruposEmpresariais } = useStore();
  const [sel, setSel] = useState(null);
  const [editar, setEditar] = useState(null); // null | {} novo | cliente em edição
  const [excluir, setExcluir] = useState(null);
  // Busca, vínculo, ordem e tamanho da página ficam guardados ao navegar entre telas.
  const [filtros, setFiltros] = usePersistente("clientes:filtros", { busca: "", vinculo: "todos", ordem: "nome_asc" });
  const [tamanho, setTamanho] = usePersistente("clientes:tamanho", 25);
  const [pagina, setPagina] = useState(1);
  const { busca, vinculo, ordem } = filtros;
  const mudaFiltro = (campo) => (v) => { setFiltros((f) => ({ ...f, [campo]: v })); setPagina(1); };
  const setBusca = mudaFiltro("busca"), setVinculo = mudaFiltro("vinculo"), setOrdem = mudaFiltro("ordem");
  const [verDup, setVerDup] = useState(false); // abrir a lista de possíveis duplicados

  // Clientes provavelmente cadastrados em duplicidade (mesmo doc ou mesmo nome
  // na unidade). Dividem receita em dois cartões e inflam a base — por isso o
  // alerta. A unificação é decisão humana; aqui só se identifica e mostra.
  const duplicados = clientesDuplicados(clientes);
  const lancDoCliente = (cid) => (lancamentos || []).filter((l) => l.clienteId === cid);

  // Acesso ao app: quem já tem login (por unidade) e envio do convite.
  const podeConvidar = acessoClienteApi.configured && PERFIS_QUE_CONVIDAM.includes(perfil);
  const [acessos, setAcessos] = useState(null); // Map "unidade|email" → situação | null (não carregado)
  const [erroAcessos, setErroAcessos] = useState("");
  const [versaoAcessos, setVersaoAcessos] = useState(0);
  const [convites, setConvites] = useState({}); // clienteId → { enviando } | { ok, msg }
  const [confirmarLote, setConfirmarLote] = useState(false);
  const [lote, setLote] = useState(null); // { total, feitos, falhas: [{ nome, erro }], rodando }
  const unidadesDosClientes = [...new Set(clientes.map((c) => c.unidadeId).filter(Boolean))].sort().join("|");
  useEffect(() => {
    if (!acessoClienteApi.configured || perfil === "cliente" || !unidadesDosClientes) return undefined;
    let vivo = true;
    Promise.all(unidadesDosClientes.split("|").map((u) => acessoClienteApi.acessos(u)))
      .then((mapas) => {
        if (!vivo) return;
        const todos = new Map();
        mapas.forEach((m) => m.forEach((v, k) => todos.set(k, v)));
        setAcessos(todos); setErroAcessos("");
      })
      .catch((e) => { if (vivo) { setAcessos(null); setErroAcessos(mensagemDe(e)); } });
    return () => { vivo = false; };
  }, [unidadesDosClientes, versaoAcessos, perfil]);

  const convidar = async (c) => {
    setConvites((s) => ({ ...s, [c.id]: { enviando: true } }));
    try {
      await acessoClienteApi.convidar(c.id);
      setConvites((s) => ({ ...s, [c.id]: { ok: true, msg: `Acesso enviado para ${c.email}.` } }));
      setVersaoAcessos((v) => v + 1);
    } catch (e) {
      setConvites((s) => ({ ...s, [c.id]: { ok: false, msg: mensagemDe(e) } }));
    }
  };
  const semAcesso = acessos ? clientes.filter((c) => situacaoAcesso(c, acessos).tipo === "sem_acesso") : [];
  const enviarLote = async () => {
    setConfirmarLote(false);
    const alvo = semAcesso.slice();
    setLote({ total: alvo.length, feitos: 0, falhas: [], rodando: true });
    for (const c of alvo) {
      try {
        await acessoClienteApi.convidar(c.id);
        setLote((l) => ({ ...l, feitos: l.feitos + 1 }));
      } catch (e) {
        setLote((l) => ({ ...l, feitos: l.feitos + 1, falhas: [...l.falhas, { nome: c.nome, erro: mensagemDe(e) }] }));
      }
      await esperar(600); // respeita o limite de envios por segundo do provedor de e-mail
    }
    setLote((l) => ({ ...l, rodando: false }));
    setVersaoAcessos((v) => v + 1);
  };

  const cli = clientes.find((c) => c.id === sel);
  const termo = busca.trim();
  const lista = listarClientes(clientes, { busca: termo, vinculo, ordem });
  const pag = paginar(lista, pagina, tamanho);
  if (cli) {
    return (
      <ClienteDetalhe
        cli={cli} onBack={() => setSel(null)} onEditar={() => { setSel(null); setEditar(cli); }} onExcluir={() => { setSel(null); setExcluir(cli); }}
        acesso={acessos ? situacaoAcesso(cli, acessos) : { tipo: cli.email ? "desconhecido" : "sem_email" }}
        podeConvidar={podeConvidar} convite={convites[cli.id]} onConvidar={() => convidar(cli)}
        go={go}
      />
    );
  }

  return (
    <div>
      <PageHead
        title="Clientes"
        sub="Contratos, planos, documentos, faturas, reservas e histórico completo."
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {podeConvidar && semAcesso.length > 0 && (
              <Btn variant="ghost" disabled={lote?.rodando} onClick={() => setConfirmarLote(true)}>
                <Send size={15} /> Enviar acesso a todos com e-mail e sem login ({semAcesso.length})
              </Btn>
            )}
            <Btn variant="ghost" disabled={!lista.length} onClick={() => baixarCSV(`clientes-${hojeArquivo()}`, [
              { titulo: "Nome", valor: (c) => c.nome }, { titulo: "CNPJ/CPF", valor: (c) => c.cnpj }, { titulo: "Situação", valor: (c) => c.status },
              { titulo: "Vínculo", valor: (c) => (c.vinculo === "avulso" ? "Avulso" : "Contrato") }, { titulo: "Plano", valor: (c) => c.plano },
              { titulo: "E-mail", valor: (c) => c.email }, { titulo: "Telefone", valor: (c) => c.telefone || c.tel }, { titulo: "Cliente desde", valor: (c) => c.desde },
            ], lista)}>
              <Download size={15} /> Exportar Excel (CSV)
            </Btn>
            <Btn onClick={() => setEditar({})}>
              <Plus size={16} /> Novo cliente
            </Btn>
          </div>
        }
      />
      {podeConvidar && erroAcessos && (
        <div role="status" style={{ fontSize: 12.5, color: C.amber, marginBottom: 12 }}>
          Não foi possível verificar quem já tem acesso ao app: {erroAcessos}
        </div>
      )}
      {lote && (
        <Card style={{ marginBottom: 14, padding: 14 }}>
          <div role="status" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13.5, color: C.text2 }}>
              {lote.rodando
                ? <>Enviando acesso ao app… <b>{lote.feitos}</b> de <b>{lote.total}</b></>
                : <>Envio concluído: <b style={{ color: C.green }}>{lote.total - lote.falhas.length}</b> enviado(s){lote.falhas.length ? <>, <b style={{ color: C.red }}>{lote.falhas.length}</b> com problema</> : ""}.</>}
            </div>
            {!lote.rodando && <button type="button" onClick={() => setLote(null)} className="cw-btn" aria-label="Fechar resumo do envio" style={{ color: C.text3, padding: 4 }}><X size={15} /></button>}
          </div>
          {lote.falhas.length > 0 && (
            <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12.5, color: C.red }}>
              {lote.falhas.map((f, i) => <li key={i}><b>{f.nome}</b>: {f.erro}</li>)}
            </ul>
          )}
        </Card>
      )}
      {duplicados.length > 0 && (
        <Card style={{ marginBottom: 14, padding: 14, borderLeft: `4px solid ${C.amber}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, color: C.text2 }}>
              <AlertCircle size={16} color={C.amber} />
              <span><b>{duplicados.length}</b> possível(is) cadastro(s) em duplicidade — o mesmo cliente aparece mais de uma vez, o que divide a receita dele em cartões separados.</span>
            </div>
            <Btn variant="ghost" onClick={() => setVerDup(true)}>Revisar duplicados</Btn>
          </div>
        </Card>
      )}
      {clientes.length > 0 && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <div style={{ position: "relative", flex: "1 1 260px" }}>
            <Search size={16} color={C.text4} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente por nome, CNPJ ou plano…" aria-label="Buscar cliente"
              style={{ ...inp, padding: "10px 36px", fontSize: 13.5 }} />
            {busca && (
              <button onClick={() => setBusca("")} className="cw-btn" title="Limpar" aria-label="Limpar busca" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", color: C.text3, padding: 4, display: "grid", placeItems: "center" }}><X size={15} /></button>
            )}
          </div>
          <select aria-label="Vínculo" value={vinculo} onChange={(e) => setVinculo(e.target.value)} style={{ ...inp, width: "auto", flex: "0 1 170px" }}>
            <option value="todos">Todos os vínculos</option>
            <option value="contrato">Com contrato</option>
            <option value="avulso">Avulsos</option>
          </select>
          <select aria-label="Ordenar por" value={ordem} onChange={(e) => setOrdem(e.target.value)} style={{ ...inp, width: "auto", flex: "0 1 190px" }}>
            {Object.entries(ORDENS_CLIENTES).map(([id, [rotulo]]) => <option key={id} value={id}>{rotulo}</option>)}
          </select>
        </div>
      )}
      {clientes.length === 0 ? (
        <Card><Empty icon={Users} title="Nenhum cliente" sub="Cadastre o primeiro cliente do coworking." /></Card>
      ) : lista.length === 0 ? (
        <Card><Empty icon={Users} title="Nada encontrado" sub={termo ? `Nenhum cliente para “${termo}”${vinculo !== "todos" ? " neste vínculo" : ""}.` : "Nenhum cliente neste vínculo."} /></Card>
      ) : (
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {pag.itens.map((c, i) => {
          const novos = correspondenciasDoCliente(correspondencias, c).filter((x) => x.status === "aguardando").length;
          const acesso = acessos ? situacaoAcesso(c, acessos) : null;
          const convite = convites[c.id];
          return (
            <div
              key={c.id}
              onClick={() => setSel(c.id)}
              className="cw-lift"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: 18,
                borderBottom: i < pag.itens.length - 1 ? `1px solid ${C.border2}` : "none",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: c.fiscal ? C.tealPale : C.cafePale,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {c.fiscal ? (
                  <Briefcase size={22} color={C.teal} />
                ) : (
                  <Users size={22} color={C.cafe} />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 16, fontWeight: 600, color: C.text }}>{c.nome}</div>
                <div style={{ fontSize: 12, color: C.text3 }}>
                  CNPJ {c.cnpj} · desde {textoDesde(c.desde)}
                </div>
                {convite?.msg && !convite.enviando && (
                  <div role="status" style={{ fontSize: 12, marginTop: 3, color: convite.ok ? C.green : C.red }}>{convite.msg}</div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Badge color={c.vinculo === "avulso" ? C.amber : C.teal} bg={c.vinculo === "avulso" ? C.amberPale : C.tealPale}>
                  {c.vinculo === "avulso" ? "Avulso" : "Contrato"}
                </Badge>
                {c.plano && <Badge color={C.cafe}>{c.plano}</Badge>}
                {grupoDoCliente(gruposEmpresariais, c.id) && <Badge color={C.blue}>Grupo: {grupoDoCliente(gruposEmpresariais, c.id).nome}</Badge>}
                {c.fiscal && <Badge color={C.teal}>Endereço Fiscal</Badge>}
                {novos > 0 && (
                  <Badge color={C.amber} bg={C.amberPale}>
                    {novos} correspondência{novos > 1 ? "s" : ""} aguardando
                  </Badge>
                )}
                <Badge
                  color={c.status === "ativo" ? C.green : C.amber}
                  bg={c.status === "ativo" ? C.greenPale : C.amberPale}
                >
                  {c.status}
                </Badge>
                <BadgeAcesso acesso={acesso} />
              </div>
              <div style={{ display: "flex", gap: 2, alignItems: "center" }} onClick={(e) => e.stopPropagation()}>
                {podeConvidar && acesso?.tipo === "sem_acesso" && (
                  <button onClick={() => convidar(c)} disabled={convite?.enviando || lote?.rodando} title={convite?.msg || "Enviar acesso ao app"} aria-label={`Enviar acesso ao app para ${c.nome}`} className="cw-btn"
                    style={{ color: convite && !convite.enviando ? (convite.ok ? C.green : C.red) : C.teal, padding: 6, opacity: convite?.enviando ? 0.5 : 1 }}>
                    <Send size={16} />
                  </button>
                )}
                <button onClick={() => setEditar(c)} title="Editar" aria-label={`Editar ${c.nome}`} className="cw-btn" style={{ color: C.text3, padding: 6 }}><Edit3 size={16} /></button>
                <button onClick={() => setExcluir(c)} title="Excluir" aria-label={`Excluir ${c.nome}`} className="cw-btn" style={{ color: C.red, padding: 6 }}><Trash2 size={16} /></button>
              </div>
              <ChevronRight size={18} color={C.text4} />
            </div>
          );
        })}
        <Paginacao p={pag} onPagina={setPagina} tamanho={tamanho} onTamanho={(n) => { setTamanho(n); setPagina(1); }} rotulo="clientes" />
      </Card>
      )}

      {editar && (
        <Modal title={editar.id ? "Editar cliente" : "Novo cliente"} onClose={() => setEditar(null)} maxWidth={460}>
          <NovoClienteForm inicial={editar} clientes={clientes} unidades={unidades} planosDe={planosDe} podeGerenciarAcesso={podeConvidar} onSalvar={async (dados) => { if (editar.id) await atualizarClienteConfirmado(editar.id, dados); else await criarClienteConfirmado(dados); setEditar(null); }} />
        </Modal>
      )}

      <ConfirmDialog
        aberto={!!excluir}
        titulo="Excluir cliente?"
        mensagem={excluir ? `O cliente "${excluir.nome}" será removido. Esta ação não pode ser desfeita.` : ""}
        onConfirmar={() => { removeCliente(excluir.id); setExcluir(null); }}
        onCancelar={() => setExcluir(null)}
      />

      <ConfirmDialog
        aberto={confirmarLote}
        perigo={false}
        titulo="Enviar acesso ao app?"
        mensagem={`${semAcesso.length} cliente(s) com e-mail e sem login vão receber um e-mail para criar a senha e entrar no app. Quem já tem acesso não recebe de novo. Clientes sem e-mail ficam de fora.`}
        textoConfirmar={`Enviar para ${semAcesso.length}`}
        onConfirmar={enviarLote}
        onCancelar={() => setConfirmarLote(false)}
      />

      {verDup && (
        <Modal title="Possíveis cadastros duplicados" onClose={() => setVerDup(false)} maxWidth={620}>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 14 }}>
            O mesmo cliente parece cadastrado mais de uma vez (mesmo documento ou mesmo nome na unidade). Confira e, se for o caso, edite ou remova o cadastro repetido — mantenha o que estiver mais completo (marcado como <b>sugerido manter</b>). Os lançamentos ficam no cadastro em que foram vinculados.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxHeight: 460, overflowY: "auto" }}>
            {duplicados.map((g, gi) => {
              const canon = canonicoDoGrupo(g.membros);
              return (
                <div key={gi} style={{ border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
                  <div style={{ padding: "8px 12px", background: C.cream, fontSize: 11.5, fontWeight: 700, color: C.text3 }}>
                    Agrupado por {g.motivos.map((m) => (m === "documento" ? "mesmo CPF/CNPJ" : "mesmo nome")).join(" e ")}
                  </div>
                  {g.membros.map((c) => {
                    const doc = docDoCliente(c);
                    const nLanc = lancDoCliente(c.id).length;
                    const ehCanon = canon && c.id === canon.id;
                    return (
                      <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 12px", borderTop: `1px solid ${C.border2}`, background: ehCanon ? C.greenPale : undefined }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6 }}>
                            {c.nome || "— sem nome —"}
                            {ehCanon && <Badge color={C.green} bg="#fff">sugerido manter</Badge>}
                          </div>
                          <div style={{ fontSize: 11.5, color: C.text3 }}>
                            {doc ? (doc.length === 14 ? "CNPJ " : "CPF ") + doc : "sem documento"}
                            {c.email ? ` · ${c.email}` : ""}{c.telefone ? ` · ${c.telefone}` : ""}
                          </div>
                          {/* a recepção não lê os lançamentos do financeiro: a contagem dela estaria errada */}
                          {perfil !== "recepcao" && <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{nLanc} lançamento(s) vinculado(s)</div>}
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button onClick={() => { setVerDup(false); setEditar(c); }} className="cw-btn" title="Abrir / editar este cadastro" style={{ color: C.cafe, padding: 6 }}><Edit3 size={15} /></button>
                          <button onClick={() => { setVerDup(false); setExcluir(c); }} className="cw-btn" title="Remover este cadastro" style={{ color: C.red, padding: 6 }}><Trash2 size={15} /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}

function BadgeAcesso({ acesso }) {
  if (!acesso) return null;
  if (acesso.tipo === "ativo") return <Badge color={C.green} bg={C.greenPale}><Smartphone size={11} /> Usa o app</Badge>;
  if (acesso.tipo === "convidado") return <Badge color={C.blue} bg={C.bluePale}><Clock size={11} /> Acesso enviado</Badge>;
  if (acesso.tipo === "sem_acesso") return <Badge color={C.text3} bg={C.cream2}>Sem acesso ao app</Badge>;
  return null;
}

function AcessoApp({ cli, acesso, podeConvidar, convite, onConvidar }) {
  const texto = {
    ativo: `Usa o app. Último acesso em ${dataCurta(acesso.ultimoLogin)}.`,
    convidado: acesso.convidadoEm
      ? `Acesso enviado em ${dataCurta(acesso.convidadoEm)}. O cliente ainda não entrou.`
      : "Tem login, mas ainda não entrou no app.",
    sem_acesso: "Ainda não tem acesso ao app.",
    sem_email: "Sem e-mail no cadastro. Cadastre o e-mail para enviar o acesso ao app.",
    desconhecido: "Não foi possível verificar o acesso ao app agora.",
  }[acesso.tipo];
  const botao = podeConvidar && (acesso.tipo === "sem_acesso" || acesso.tipo === "convidado");
  return (
    <div style={{ marginTop: 16, borderTop: `1px solid ${C.border2}`, paddingTop: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.text3, letterSpacing: 0.3, marginBottom: 8 }}>ACESSO AO APP</div>
      <div style={{ fontSize: 13, color: acesso.tipo === "sem_email" ? C.amber : C.text2 }}>{texto}</div>
      {botao && (
        <Btn variant={acesso.tipo === "sem_acesso" ? "teal" : "ghost"} style={{ width: "100%", marginTop: 10, fontSize: 13, padding: "9px 12px" }} disabled={convite?.enviando} onClick={onConvidar}>
          <Send size={14} /> {convite?.enviando ? "Enviando…" : acesso.tipo === "sem_acesso" ? "Enviar acesso ao app" : "Reenviar acesso"}
        </Btn>
      )}
      {botao && !convite && (
        <div style={{ fontSize: 11, color: C.text4, marginTop: 6 }}>
          {cli.nome} recebe em {cli.email} um e-mail para criar a senha e ver plano, faturas, reservas e correspondências.
        </div>
      )}
      {convite && !convite.enviando && (
        <div role="status" style={{ fontSize: 12, marginTop: 8, color: convite.ok ? C.green : C.red }}>{convite.msg}</div>
      )}
    </div>
  );
}

// E-mails extras com acesso de LOGIN à conta (co-acesso). Só aparece em cliente
// já salvo e para quem pode gerenciar (admin/master/recepção). As ações batem na
// Edge convidar-coacesso, que confere a permissão de novo.
function CoacessoClienteSection({ clienteId, emailPrincipal }) {
  const [lista, setLista] = useState(null); // null = carregando
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState("");
  const [acao, setAcao] = useState(""); // e-mail em processamento
  const [aviso, setAviso] = useState("");

  const carregar = () => {
    setErro("");
    acessoClienteApi.coacessos(clienteId)
      .then((r) => setLista(r || []))
      .catch((e) => { setLista([]); setErro(mensagemDe(e) || "Não foi possível carregar os acessos."); });
  };
  useEffect(carregar, [clienteId]);

  const conceder = async () => {
    const email = novo.trim().toLowerCase();
    if (!email || acao) return;
    setAcao(email); setErro(""); setAviso("");
    try {
      await acessoClienteApi.concederCoacesso(clienteId, email);
      setNovo(""); setAviso(`Convite de acesso enviado para ${email}.`);
      carregar();
    } catch (e) { setErro(mensagemDe(e) || "Não foi possível conceder o acesso."); }
    finally { setAcao(""); }
  };

  const revogar = async (email) => {
    if (acao) return;
    setAcao(email); setErro(""); setAviso("");
    try {
      await acessoClienteApi.revogarCoacesso(clienteId, email);
      carregar();
    } catch (e) { setErro(mensagemDe(e) || "Não foi possível remover o acesso."); }
    finally { setAcao(""); }
  };

  const ativos = (lista || []).filter((l) => l.ativo);
  return (
    <div>
      {lista === null ? (
        <div style={{ fontSize: 12, color: C.text4 }}>Carregando acessos…</div>
      ) : ativos.length === 0 ? (
        <div style={{ fontSize: 12, color: C.text4, marginBottom: 8 }}>Nenhum e-mail extra com acesso. O e-mail principal ({emailPrincipal || "—"}) acessa pela opção de convidar o cliente.</div>
      ) : (
        ativos.map((l) => (
          <div key={l.login_email} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <Mail size={14} style={{ color: C.text4, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis" }}>{l.login_email}</span>
            <Btn variant="ghost" disabled={!!acao} aria-label={`Remover acesso de ${l.login_email}`} onClick={() => revogar(l.login_email)}>
              {acao === l.login_email ? "…" : "Remover acesso"}
            </Btn>
          </div>
        ))
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <input type="email" value={novo} aria-label="Novo e-mail com acesso" placeholder="pessoa@email.com" style={{ ...inp, minWidth: 0 }}
          onChange={(e) => setNovo(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); conceder(); } }} />
        <Btn variant="ghost" disabled={!novo.trim() || !!acao} onClick={conceder}>
          <Send size={14} /> {acao && acao === novo.trim().toLowerCase() ? "Enviando…" : "Dar acesso"}
        </Btn>
      </div>
      <p style={{ fontSize: 12, color: C.text3, marginTop: 6 }}>
        O e-mail recebe um convite para criar a senha e passa a ver a conta inteira (plano, faturas, boletos, notas, reservas, créditos e correspondências), igual ao e-mail principal. Remover o acesso tira essa visão na hora.
      </p>
      {aviso && <div role="status" style={{ fontSize: 12, marginTop: 6, color: C.green }}>{aviso}</div>}
      {erro && <div role="alert" style={{ fontSize: 12, marginTop: 6, color: C.red }}>{erro}</div>}
    </div>
  );
}

function NovoClienteForm({ inicial = {}, clientes = [], unidades, planosDe, podeGerenciarAcesso = false, onSalvar }) {
  const [f, setF] = useState({
    nome: inicial.nome || "", cnpj: inicial.cnpj || "", plano: inicial.plano || "",
    vinculo: inicial.vinculo === "avulso" ? "avulso" : "contrato",
    unidade: inicial.unidade || unidades[0]?.nome || "", fiscal: inicial.fiscal || false,
    contato: inicial.contato || "", email: inicial.email || "", emailsAdicionais: inicial.emailsAdicionais || [], tel: inicial.tel || "",
    cep: inicial.cep || "", endereco: inicial.endereco || "", numero: inicial.numero || "",
    bairro: inicial.bairro || "", cidade: inicial.cidade || "", uf: inicial.uf || "",
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState("");
  const valido = f.nome.trim();
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState("");
  const docInfo = analisarDocumento(f.cnpj);
  const salvar = async () => {
    if (!valido || salvando) return;
    setErroSalvar("");
    // Documento só é exigido válido em cadastro novo ou quando o número foi alterado (cadastros antigos seguem editáveis).
    const docMudou = limparDocumento(f.cnpj) !== limparDocumento(inicial.cnpj);
    if (!docInfo.valido && (!inicial.id || docMudou)) { setErroSalvar(docInfo.motivo); return; }
    const unidadeSel = unidades.find((u) => u.nome === f.unidade)?.id;
    if (!inicial.id || docMudou || f.nome.trim() !== String(inicial.nome || "").trim()) {
      const dup = acharDuplicidade(clientes, { id: inicial.id, unidadeId: unidadeSel, nome: f.nome, cnpj: f.cnpj });
      if (dup.bloqueio) { setErroSalvar(`Já existe um cliente com este ${docInfo.tipo === "cpf" ? "CPF" : "CNPJ"} nesta unidade: ${dup.bloqueio.nome}. Abra o cadastro existente em vez de criar outro.`); return; }
      if (dup.avisos.length) {
        const linhas = dup.avisos.map((a) => `• ${a.cliente.nome} (${a.tipo === "nome" ? "mesmo nome nesta unidade" : "mesmo documento em outra unidade"})`).join("\n");
        if (!(await confirmar(`Já existe cadastro parecido:\n${linhas}\n\nSe for outra empresa do mesmo grupo, cadastre e depois vincule ao grupo. Cadastrar mesmo assim?`, { titulo: "Possível cadastro duplicado", textoConfirmar: "Cadastrar mesmo assim" }))) return;
      }
    }
    setSalvando(true);
    try {
      const contatos = validarEmailsCliente(f.email, f.emailsAdicionais);
      await onSalvar({ ...f, ...contatos, desde: inicial.desde || new Date().toISOString().slice(0, 10) });
    } catch (e) { setErroSalvar(e.message || "Não foi possível salvar o cliente."); }
    finally { setSalvando(false); }
  };
  const unidadeId = unidades.find((u) => u.nome === f.unidade)?.id;
  const planos = (planosDe && unidadeId) ? planosDe(unidadeId) : [];
  // Busca dados da empresa pelo CNPJ (só CNPJ = 14 dígitos) e preenche os campos.
  const buscarDoc = (v) => {
    const doc = String(v || "").replace(/\D/g, "");
    if (doc.length !== 14) { setErroBusca("Informe um CNPJ com 14 dígitos para buscar."); return; }
    setErroBusca(""); setBuscando(true);
    buscarCnpj(v).then((r) => {
      if (!r) { setErroBusca("CNPJ não encontrado."); return; }
      setF((p) => ({
        ...p,
        nome: r.razaoSocial || p.nome,
        email: p.email || r.email || "",
        tel: p.tel || r.telefone || "",
        cep: p.cep || r.cep || "",
        endereco: p.endereco || r.logradouro || "",
        numero: p.numero || r.numero || "",
        bairro: p.bairro || r.bairro || "",
        cidade: p.cidade || r.municipio || "",
        uf: p.uf || r.uf || "",
      }));
    }).catch(() => setErroBusca("Não foi possível buscar agora.")).finally(() => setBuscando(false));
  };
  const onCnpj = (e) => {
    const v = e.target.value; setF((p) => ({ ...p, cnpj: v }));
    if (v.replace(/\D/g, "").length === 14) buscarDoc(v);
  };
  const onCep = (e) => {
    const v = e.target.value; setF((p) => ({ ...p, cep: v }));
    if (v.replace(/\D/g, "").length === 8) {
      setBuscando(true);
      buscarCep(v).then((r) => { if (r) setF((p) => ({ ...p, endereco: p.endereco || r.logradouro || "", bairro: p.bairro || r.bairro || "", cidade: p.cidade || r.cidade || "", uf: p.uf || r.uf || "" })); }).finally(() => setBuscando(false));
    }
  };
  return (
    <>
      <Field label="Nome / razão social"><input value={f.nome} onChange={set("nome")} style={inp} placeholder="Ex: Mendes Advocacia" /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="CPF / CNPJ">
          <div style={{ display: "flex", gap: 6 }}>
            <input value={f.cnpj} onChange={onCnpj} style={{ ...inp, flex: 1 }} placeholder="00.000.000/0001-00" inputMode="numeric" />
            <button type="button" onClick={() => buscarDoc(f.cnpj)} disabled={buscando} className="cw-btn" style={{ padding: "0 14px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.cafePale, color: C.cafe, fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap", opacity: buscando ? 0.6 : 1 }}>{buscando ? "…" : "Buscar"}</button>
          </div>
          {!docInfo.vazio && (
            <div role={docInfo.valido ? "status" : "alert"} style={{ fontSize: 11.5, marginTop: 4, color: docInfo.valido ? C.green : C.red }}>
              {docInfo.valido ? `${docInfo.tipo === "cpf" ? "CPF" : "CNPJ"} válido` : docInfo.motivo}
            </div>
          )}
        </Field>
        <Field label="Unidade">
          <select value={f.unidade} onChange={set("unidade")} style={inp}>
            {unidades.map((u) => <option key={u.id} value={u.nome}>{u.nome}</option>)}
          </select>
        </Field>
      </div>
      {erroBusca && <div style={{ fontSize: 11.5, color: C.red, marginTop: -6, marginBottom: 10 }}>{erroBusca}</div>}
      <Field label="Tipo de cliente">
        <select value={f.vinculo} onChange={set("vinculo")} style={inp}>
          <option value="contrato">Com contrato / plano (recorrente)</option>
          <option value="avulso">Avulso (uso pontual)</option>
        </select>
        <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>
          {f.vinculo === "avulso" ? "Cliente de uso pontual — sem cobrança recorrente. O plano abaixo é opcional." : "Cliente com contrato/plano recorrente."}
        </div>
      </Field>
      <Field label="Plano / contrato">
        <select value={f.plano} onChange={set("plano")} style={inp}>
          <option value="">— sem plano —</option>
          {f.plano && !planos.some((p) => p.nome === f.plano) && <option value={f.plano}>{f.plano}</option>}
          {planos.map((p) => <option key={p.id} value={p.nome}>{p.nome}{p.preco ? ` · ${fmt(p.preco)}/mês` : ""}</option>)}
        </select>
        {planos.length === 0 && <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>Cadastre planos em “Planos e serviços” para vincular aqui.</div>}
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Contato"><input value={f.contato} onChange={set("contato")} style={inp} placeholder="Pessoa de contato" /></Field>
        <Field label="Telefone"><input value={f.tel} onChange={set("tel")} style={inp} placeholder="(31) 9...." /></Field>
      </div>
      <Field label="E-mail">
        <input value={f.email} onChange={set("email")} style={inp} type="email" placeholder="contato@empresa.com.br" />
        <div style={{ fontSize: 11, color: C.text3, marginTop: 4 }}>E-mail principal para acesso ao app e comunicações.</div>
      </Field>
      <Field label="E-mails adicionais para cópias financeiras">
        {f.emailsAdicionais.map((email, i) => <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input type="email" aria-label={`E-mail adicional ${i + 1}`} value={email} style={{ ...inp, minWidth: 0 }} onChange={e => setF({ ...f, emailsAdicionais: f.emailsAdicionais.map((v, j) => j === i ? e.target.value : v) })} />
          <Btn variant="ghost" aria-label={`Remover e-mail adicional ${i + 1}`} onClick={() => setF({ ...f, emailsAdicionais: f.emailsAdicionais.filter((_, j) => j !== i) })}>Remover</Btn>
        </div>)}
        <Btn variant="ghost" disabled={f.emailsAdicionais.length >= 10} onClick={() => setF({ ...f, emailsAdicionais: [...f.emailsAdicionais, ""] })}>+ Adicionar e-mail</Btn>
        <p style={{ fontSize: 12, color: C.text3, marginTop: 6 }}>Recebem cópias de cobranças, boletos e notas enviados pelo CafeWorking. Não recebem convites nem acesso à conta.</p>
      </Field>
      {acessoClienteApi.configured && inicial.id && podeGerenciarAcesso && (
        <Field label="E-mails com acesso ao sistema">
          <CoacessoClienteSection clienteId={inicial.id} emailPrincipal={f.email} />
        </Field>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 0.8fr", gap: 12 }}>
        <Field label="CEP"><input value={f.cep} onChange={onCep} style={inp} placeholder="00000-000" inputMode="numeric" aria-label="CEP do cliente" /></Field>
        <Field label="Endereço"><input value={f.endereco} onChange={set("endereco")} style={inp} placeholder="Rua / Av." /></Field>
        <Field label="Número"><input value={f.numero} onChange={set("numero")} style={inp} placeholder="Nº" aria-label="Número do endereço" /></Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1.4fr 0.6fr", gap: 12 }}>
        <Field label="Bairro"><input value={f.bairro} onChange={set("bairro")} style={inp} placeholder="Bairro" /></Field>
        <Field label="Cidade"><input value={f.cidade} onChange={set("cidade")} style={inp} placeholder="Cidade" /></Field>
        <Field label="UF"><input value={f.uf} onChange={set("uf")} style={inp} placeholder="UF" maxLength={2} /></Field>
      </div>
      {buscando && <div style={{ fontSize: 11, color: C.text4, marginTop: -6, marginBottom: 10 }}>Buscando dados…</div>}
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.text2, margin: "4px 0 14px", cursor: "pointer" }}>
        <input type="checkbox" checked={f.fiscal} onChange={(e) => setF({ ...f, fiscal: e.target.checked })} /> Usa endereço fiscal (recebe correspondências)
      </label>
      {erroSalvar && <p role="alert" style={{ color: C.red, marginBottom: 12 }}>{erroSalvar}</p>}
      <Btn disabled={!valido || salvando} style={{ width: "100%", justifyContent: "center" }} onClick={salvar}>
        <Plus size={16} /> {salvando ? "Salvando…" : inicial.id ? "Salvar cliente" : "Cadastrar cliente"}
      </Btn>
    </>
  );
}

const CREDITO_LABEL = { sala_reuniao: "Sala reunião (h)", coworking: "Coworking (h)", daypass: "Day-pass", correspondencia: "Correspond." };

function CreditosCliente({ cli }) {
  const { saldosCliente, planosDe, concederCreditosPlano, ajustarCredito, CREDITO_TIPOS, ledgerDe } = useStore();
  const [aj, setAj] = useState({ tipo: "sala_reuniao", qtd: "", motivo: "" });
  const [feito, setFeito] = useState("");
  const saldos = saldosCliente(cli.id);
  const planos = planosDe ? planosDe(cli.unidadeId) : [];
  const plano = planos.find((p) => p.nome === cli.plano);
  const temDireitos = plano && plano.direitos && Object.values(plano.direitos).some((v) => typeof v === "number" && v > 0);
  const mov = ledgerDe(cli.id).length;
  const conceder = () => { const n = concederCreditosPlano(cli, plano); if (n) setFeito(`Créditos do plano "${plano.nome}" gerados.`); };
  const ajustar = () => { if (!+aj.qtd) return; ajustarCredito(cli.unidadeId, cli.id, aj.tipo, +aj.qtd, aj.motivo.trim()); setAj({ ...aj, qtd: "", motivo: "" }); setFeito("Ajuste lançado."); };

  return (
    <div style={{ marginTop: 16, borderTop: `1px solid ${C.border2}`, paddingTop: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: C.text3, letterSpacing: 0.3 }}>CRÉDITOS DO PLANO</span>
        {temDireitos && <button type="button" onClick={conceder} style={{ fontSize: 12, fontWeight: 600, color: C.teal, background: C.tealPale, border: "none", borderRadius: 8, padding: "5px 10px", cursor: "pointer" }}>+ Gerar do plano</button>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        {CREDITO_TIPOS.map((t) => (
          <div key={t} style={{ background: C.cream2, borderRadius: 10, padding: "8px 10px" }}>
            <div style={{ fontSize: 10.5, color: C.text3 }}>{CREDITO_LABEL[t]}</div>
            <div style={{ fontFamily: serif, fontSize: 18, color: saldos[t] > 0 ? C.cafe : C.text4 }}>{saldos[t]}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.7fr auto", gap: 6 }}>
        <select value={aj.tipo} onChange={(e) => setAj({ ...aj, tipo: e.target.value })} style={{ ...inp, padding: "8px 10px" }}>
          {CREDITO_TIPOS.map((t) => <option key={t} value={t}>{CREDITO_LABEL[t]}</option>)}
        </select>
        <input type="number" value={aj.qtd} onChange={(e) => setAj({ ...aj, qtd: e.target.value })} placeholder="±qtd" style={{ ...inp, padding: "8px 10px" }} aria-label="Quantidade do ajuste" />
        <button type="button" onClick={ajustar} style={{ padding: "9px 12px", borderRadius: 9, border: `1px solid ${C.border}`, background: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Ajustar</button>
      </div>
      <input value={aj.motivo} onChange={(e) => setAj({ ...aj, motivo: e.target.value })} placeholder="Motivo do ajuste (auditável)" style={{ ...inp, padding: "8px 10px", marginTop: 6 }} aria-label="Motivo do ajuste" />
      {feito && <div style={{ fontSize: 11.5, color: C.green, marginTop: 6 }}>{feito}</div>}
      <div style={{ fontSize: 10.5, color: C.text4, marginTop: 6 }}>{mov} movimentação(ões) registradas.</div>
      <HorasSalaMes cli={cli} />
    </div>
  );
}

// Cliente antigo (sem assinatura pelo site) tem saldo zero de horas: a equipe
// lança as horas de sala do mês. Grava em creditos_ledger (auditado no banco) e
// a reserva pela recepção consome essas horas antes de cobrar excedente.
const TIPOS_HORAS = { sala_reuniao: "Sala de reunião", coworking: "Coworking (estação compartilhada)" };
const mesAtualISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
const mesBR = (iso) => { const [a, m] = String(iso).split("-"); return `${m}/${a}`; };

function HorasSalaMes({ cli }) {
  const { lancarHorasSalaMes, ledgerDe, saldoCreditos } = useStore();
  const [f, setF] = useState({ tipo: "sala_reuniao", horas: "", mes: mesAtualISO(), motivo: "" });
  const [estado, setEstado] = useState({ salvando: false, erro: "", ok: "" });
  const [repetido, setRepetido] = useState(null); // lançamentos anteriores do mesmo mês/tipo
  const horas = Math.floor(Number(f.horas));
  const valido = horas > 0 && horas <= 200 && /^\d{4}-\d{2}$/.test(f.mes) && f.motivo.trim().length >= 5;
  const referencia = `horas_mes:${f.mes}:${f.tipo}`;

  const gravar = async () => {
    setRepetido(null);
    setEstado({ salvando: true, erro: "", ok: "" });
    try {
      await lancarHorasSalaMes(cli, f.tipo, horas, `Horas de sala ${mesBR(f.mes)} · ${f.motivo.trim()}`, referencia);
      setEstado({ salvando: false, erro: "", ok: `${horas} h de ${TIPOS_HORAS[f.tipo].toLowerCase()} lançadas para ${mesBR(f.mes)}.` });
      setF((p) => ({ ...p, horas: "", motivo: "" }));
    } catch (e) {
      setEstado({ salvando: false, erro: mensagemDe(e, "Não foi possível lançar as horas. Nada foi gravado; tente de novo."), ok: "" });
    }
  };
  const pedirLancamento = () => {
    if (!valido || estado.salvando) return;
    const anteriores = ledgerDe(cli.id).filter((e) => e.referenciaId === referencia);
    if (anteriores.length) { setRepetido(anteriores); return; }
    gravar();
  };

  return (
    <div style={{ marginTop: 14, background: C.cream, borderRadius: 12, padding: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Lançar horas de sala do mês</div>
      <div style={{ fontSize: 11.5, color: C.text3, margin: "2px 0 10px" }}>
        Para cliente antigo, sem assinatura pelo site. Saldo atual: {saldoCreditos(cli.id, f.tipo)} h de {TIPOS_HORAS[f.tipo].toLowerCase()}.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 1fr", gap: 6 }}>
        <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} style={{ ...inp, padding: "8px 10px" }} aria-label="Tipo de sala">
          {Object.entries(TIPOS_HORAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="number" min="1" max="200" step="1" value={f.horas} onChange={(e) => setF({ ...f, horas: e.target.value })} placeholder="Horas" style={{ ...inp, padding: "8px 10px" }} aria-label="Quantidade de horas" />
        <input type="month" value={f.mes} onChange={(e) => setF({ ...f, mes: e.target.value })} style={{ ...inp, padding: "8px 10px" }} aria-label="Mês de referência" />
      </div>
      <input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} maxLength={200} placeholder="Motivo (ex.: contrato antigo prevê 4 h/mês)" style={{ ...inp, padding: "8px 10px", marginTop: 6 }} aria-label="Motivo do lançamento" />
      {!cli.email && (
        <div style={{ fontSize: 11.5, color: C.amber, marginTop: 6 }}>
          Cliente sem e-mail: as horas valem nas reservas feitas pela recepção, mas o cliente não as vê no app.
        </div>
      )}
      {repetido && (
        <div role="alert" style={{ fontSize: 12, color: C.amber, background: C.amberPale, borderRadius: 8, padding: "8px 10px", marginTop: 8 }}>
          Já foram lançadas {repetido.reduce((s, e) => s + (e.quantidade || 0), 0)} h de {TIPOS_HORAS[f.tipo].toLowerCase()} em {mesBR(f.mes)} para este cliente. Lançar mais {horas} h mesmo assim?
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" onClick={gravar} style={{ fontSize: 12, fontWeight: 600, color: "#fff", background: C.amber, border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>Lançar mesmo assim</button>
            <button type="button" onClick={() => setRepetido(null)} style={{ fontSize: 12, fontWeight: 600, color: C.text2, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>Cancelar</button>
          </div>
        </div>
      )}
      <Btn variant="teal" style={{ width: "100%", marginTop: 8, fontSize: 13, padding: "9px 12px", opacity: valido ? 1 : 0.5 }} disabled={estado.salvando || !!repetido} onClick={pedirLancamento}>
        {estado.salvando ? "Lançando…" : "Lançar horas"}
      </Btn>
      {!valido && (f.horas || f.motivo) && <div style={{ fontSize: 11, color: C.text4, marginTop: 5 }}>Informe as horas (1 a 200) e o motivo (mínimo 5 letras).</div>}
      {estado.erro && <div role="alert" style={{ fontSize: 12, color: C.red, marginTop: 6 }}>{estado.erro}</div>}
      {estado.ok && <div role="status" style={{ fontSize: 12, color: C.green, marginTop: 6 }}>{estado.ok}</div>}
    </div>
  );
}

function ClienteDetalhe({ cli, onBack, onEditar, onExcluir, acesso, podeConvidar, convite, onConvidar, go }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <button
          onClick={onBack}
          style={{ fontSize: 14, color: C.text3, display: "flex", alignItems: "center", gap: 4 }}
        >
          <ChevronLeft size={16} /> Voltar para clientes
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn variant="ghost" style={{ padding: "8px 12px", fontSize: 13 }} onClick={onEditar}><Edit3 size={14} /> Editar</Btn>
          <Btn variant="ghost" style={{ padding: "8px 12px", fontSize: 13, color: C.red, borderColor: C.redPale }} onClick={onExcluir}><Trash2 size={14} /> Excluir</Btn>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: 16 }} className="cw-grid-stack">
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                background: cli.fiscal ? C.tealPale : C.cafePale,
                display: "grid",
                placeItems: "center",
              }}
            >
              {cli.fiscal ? (
                <Briefcase size={26} color={C.teal} />
              ) : (
                <Users size={26} color={C.cafe} />
              )}
            </div>
            <div>
              <div style={{ fontFamily: serif, fontSize: 22, color: C.text }}>{cli.nome}</div>
              <Badge
                color={cli.status === "ativo" ? C.green : C.amber}
                bg={cli.status === "ativo" ? C.greenPale : C.amberPale}
              >
                {cli.status}
              </Badge>
            </div>
          </div>
          {[
            [FileText, "CNPJ", cli.cnpj],
            [Briefcase, "Plano", cli.plano],
            [Building, "Unidade", cli.unidade],
            [Users, "Contato", cli.contato],
            [Mail, "E-mail", cli.email],
            [Mail, "Cópias financeiras", (cli.emailsAdicionais || []).join(", ") || "—"],
            [Phone, "Telefone", cli.tel],
            [MapPin, "Endereço", [[cli.endereco, cli.numero].filter(Boolean).join(", "), cli.cep].filter(Boolean).join(" · ")],
          ].map(([Ic, l, v], i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 0",
                borderBottom: i < 5 ? `1px solid ${C.border2}` : "none",
              }}
            >
              <Ic size={17} color={C.text4} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: C.text3 }}>{l}</div>
                <div style={{ fontSize: 14, color: C.text, fontWeight: 500 }}>{v}</div>
              </div>
            </div>
          ))}
          {cli.fiscal && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                background: C.tealPale,
                borderRadius: 12,
                display: "flex",
                gap: 10,
              }}
            >
              <Briefcase size={18} color={C.teal} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 13, color: C.teal2 }}>
                Cliente com <b>endereço fiscal ativo</b>. Correspondências recebidas são digitalizadas
                e disponibilizadas aqui.
              </div>
            </div>
          )}
          {acessoClienteApi.configured && <AcessoApp cli={cli} acesso={acesso} podeConvidar={podeConvidar} convite={convite} onConvidar={onConvidar} />}
          <CreditosCliente cli={cli} />
        </Card>

        <DocumentosCorrespondencias cli={cli} go={go} />
      </div>
      <Ficha360Cliente cli={cli} />
    </div>
  );
}

const STATUS_CORRESP = {
  aguardando: [C.amber, C.amberPale, "Aguardando retirada"],
  digitalizada: [C.blue, C.bluePale, "Digitalizada"],
  notificado: [C.teal, C.tealPale, "Cliente notificado"],
  retirada: [C.green, C.greenPale, "Retirada"],
};
const dataCorresp = (c) => (c.recebidoEm ? dataCurta(c.recebidoEm) : c.recebido || "");

// Card do detalhe: correspondências reais do cliente (as mesmas da tela
// Correspondências) e, no modo conectado, os documentos que ele enviou na
// assinatura pelo site (só leitura; o arquivo abre em Assinaturas).
function DocumentosCorrespondencias({ cli, go }) {
  const { correspondencias, setActiveUnit, perfil } = useStore();
  const corresp = correspondenciasDoCliente(correspondencias, cli)
    .slice()
    .sort((a, b) => String(b.recebidoEm || b.recebido || "").localeCompare(String(a.recebidoEm || a.recebido || "")));
  const [docs, setDocs] = useState(null); // null = carregando
  const [erroDocs, setErroDocs] = useState(false);
  useEffect(() => {
    if (!supabaseConfigured || !cli.unidadeId || !cli.email) { setDocs([]); return undefined; }
    let vivo = true;
    setDocs(null); setErroDocs(false);
    fetchDocumentosAssinaturaDoCliente(cli.unidadeId, cli.email).then((r) => {
      if (!vivo) return;
      if (r === null) { setErroDocs(true); setDocs([]); } else setDocs(r);
    });
    return () => { vivo = false; };
  }, [cli.id, cli.unidadeId, cli.email]);

  const irPara = (pagina) => {
    if (!go) return;
    if (cli.unidadeId) setActiveUnit(cli.unidadeId);
    go(pagina);
  };
  const registrar = () => { abrirRegistroCorrespondencia(cli.id); irPara("corresp"); };
  const linha = (i, total) => ({ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: i < total - 1 ? `1px solid ${C.border2}` : "none" });
  const titulo = { fontSize: 11, fontWeight: 700, color: C.text3, letterSpacing: 0.4, margin: "4px 0 2px" };
  // Só oferece atalho para tela que o perfil abre (financeiro não tem Correspondências).
  const podeIr = (pagina) => { const m = PERFIS[perfil]?.modules; return Boolean(go) && (!m || m.includes(pagina)); };

  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Documentos & Correspondências</div>
        {podeIr("corresp") && (
          <Btn variant="teal" style={{ padding: "8px 14px", fontSize: 13 }} onClick={registrar}>
            <PackageCheck size={15} /> Registrar correspondência
          </Btn>
        )}
      </div>

      <div style={titulo}>CORRESPONDÊNCIAS</div>
      {corresp.length === 0 ? (
        <Empty icon={PackageCheck} title="Nenhuma correspondência registrada" sub="Quando a recepção registrar um recebimento para este cliente, ele aparece aqui." />
      ) : (
        <>
          {corresp.slice(0, 8).map((c, i, arr) => {
            const s = STATUS_CORRESP[c.status] || STATUS_CORRESP.aguardando;
            return (
              <div key={c.id} style={linha(i, arr.length)}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: c.urgente ? C.redPale : s[1], display: "grid", placeItems: "center", flexShrink: 0 }}>
                  {c.urgente ? <AlertCircle size={18} color={C.red} /> : <PackageCheck size={18} color={s[0]} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{c.remetente || "Remetente não informado"}</div>
                  <div style={{ fontSize: 12, color: C.text3 }}>{[c.tipo, dataCorresp(c), c.anexo ? "com anexo" : ""].filter(Boolean).join(" · ")}</div>
                </div>
                <Badge color={s[0]} bg={s[1]}>{s[2]}</Badge>
              </div>
            );
          })}
          {podeIr("corresp") && (
            <button type="button" onClick={() => irPara("corresp")} className="cw-btn" style={{ fontSize: 12.5, color: C.teal, fontWeight: 600, padding: "8px 0 0" }}>
              {corresp.length > 8 ? `Ver as ${corresp.length} em Correspondências` : "Abrir em Correspondências"} <ChevronRight size={13} style={{ verticalAlign: -2 }} />
            </button>
          )}
        </>
      )}

      {supabaseConfigured && (
        <>
          <div style={{ ...titulo, marginTop: 18 }}>DOCUMENTOS DA ASSINATURA</div>
          {docs === null ? (
            <div style={{ fontSize: 12.5, color: C.text4, padding: "10px 0" }}>Carregando…</div>
          ) : erroDocs ? (
            <div style={{ fontSize: 12.5, color: C.amber, padding: "10px 0" }}>Não foi possível carregar os documentos agora.</div>
          ) : docs.length === 0 ? (
            <div style={{ fontSize: 12.5, color: C.text4, padding: "10px 0" }}>
              {cli.email ? "Nenhum documento enviado pelo cliente na assinatura pelo site." : "Cliente sem e-mail no cadastro: não dá para localizar a assinatura."}
            </div>
          ) : (
            <>
              {docs.map((d, i) => (
                <div key={d.id} style={linha(i, docs.length)}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: C.tealPale, display: "grid", placeItems: "center", flexShrink: 0 }}>
                    <FileCheck size={18} color={C.teal} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.nome_arquivo}</div>
                    <div style={{ fontSize: 12, color: C.text3 }}>{TIPOS_DOCUMENTO[d.tipo] || d.tipo} · {dataCurta(d.created_at)}</div>
                  </div>
                </div>
              ))}
              {podeIr("assinaturas") && (
                <button type="button" onClick={() => irPara("assinaturas")} className="cw-btn" style={{ fontSize: 12.5, color: C.teal, fontWeight: 600, padding: "8px 0 0" }}>
                  Conferir e abrir os arquivos em Assinaturas <ChevronRight size={13} style={{ verticalAlign: -2 }} />
                </button>
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}
