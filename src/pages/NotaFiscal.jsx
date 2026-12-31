import { useState } from "react";
import { avisar } from "../lib/dialogos.js";
import SelecionarCliente from "../components/SelecionarCliente.jsx";
import {
  ExternalLink, FileText, Receipt, Plus, Download, XCircle, SlidersHorizontal, CheckCircle2,
  Building2, Percent, ShieldCheck, Coins, KeyRound, UploadCloud, AlertTriangle, Search,
} from "lucide-react";
import { Card, Badge, Btn, PageHead, Modal, Field, Empty, FileInput } from "../components/ui.jsx";
import { C, serif, sans, fmt, inp } from "../lib/theme.js";
import { chaveDaNota, linkPortal, htmlEspelho } from "../lib/espelhoNota.js";
import { useStore } from "../lib/store.jsx";
import { nfseApi } from "../lib/nfseApi.js";
import { buscarCnpj, buscarCep } from "../lib/lookup.js";
import { comparativoIss } from "../lib/iss.js";
import { podeLerEntidade } from "../lib/permissoes.js";

const STATUS = {
  autorizada: { label: "Autorizada", cor: C.green, bg: C.greenPale },
  processando: { label: "Processando", cor: C.amber, bg: C.amberPale },
  cancelada: { label: "Cancelada", cor: C.text3, bg: C.cream2 },
  erro: { label: "Erro", cor: C.red, bg: C.redPale },
  // Ambiente de teste sem certificado: sem valor fiscal e sem e-mail ao cliente.
  simulada: { label: "Simulada · sem valor fiscal", cor: C.text3, bg: C.cream2 },
};
const REGIMES = ["Simples Nacional", "Lucro Presumido", "Lucro Real", "MEI"];
// Regime especial de tributação (regEspTrib da DPS: 0 a 6). O backend traduz o
// texto para o código. MEI e ME/EPP não são regime especial (vêm do regime).
const REGIMES_ESPECIAIS = [
  ["nenhum", "Nenhum"], ["Ato Cooperado (cooperativa)", "Ato Cooperado (cooperativa)"], ["Estimativa", "Estimativa"],
  ["Microempresa Municipal", "Microempresa Municipal"], ["Notário ou Registrador", "Notário ou Registrador"],
  ["Profissional Autônomo", "Profissional Autônomo"], ["Sociedade de Profissionais", "Sociedade de Profissionais"],
];
const regimeEspecialDaTela = (v) => {
  if (!v || v === "MEI" || v === "ME/EPP Simples Nacional") return "nenhum";
  if (v === "Cooperativa") return "Ato Cooperado (cooperativa)";
  return v;
};
const fmtData = (d) => (d ? d.split("-").reverse().join("/") : "—");

export default function NotaFiscal() {
  const store = useStore();
  const { activeUnit, unidadeAtiva } = store;
  const cfg = store.configFiscalDe(activeUnit);
  const notas = store.notasFiscaisDe(activeUnit);
  const [aba, setAba] = useState("notas");
  const [emitir, setEmitir] = useState(false);
  const [busca, setBusca] = useState("");
  const [emiDe, setEmiDe] = useState("");
  const [emiAte, setEmiAte] = useState("");

  const simuladas = notas.filter((n) => n.status === "simulada").length;
  const faturado = notas.filter((n) => n.status === "autorizada").reduce((s, n) => s + n.valor, 0);
  // ISS destacado (nas notas) e ISS recolhido (guias pagas) são coisas diferentes: ver lib/iss.js.
  const anoIss = new Date().getFullYear();
  const veLancamentos = podeLerEntidade(store.perfil, "lancamentos");
  const iss = comparativoIss(notas, veLancamentos ? store.lancamentosDe(activeUnit) : [], { ano: anoIss });
  const ativa = cfg?.emissaoAtiva;

  // Filtro local: busca por tomador/número/descrição + período de emissão.
  const normTxt = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const qn = normTxt(busca.trim());
  const notasFiltradas = notas.filter((n) => {
    if (qn && !(normTxt(n.tomador).includes(qn) || normTxt(n.descricao).includes(qn) || String(n.numero || "").includes(busca.trim()))) return false;
    const d = String(n.emitidaEm || "").slice(0, 10);
    if (emiDe && d < emiDe) return false;
    if (emiAte && d > emiAte) return false;
    return true;
  });
  const filtroAtivo = !!(busca.trim() || emiDe || emiAte);
  const limparFiltros = () => { setBusca(""); setEmiDe(""); setEmiAte(""); };

  return (
    <div>
      <PageHead
        title="Notas Fiscais"
        sub={`Emissão de NFS-e da unidade ${unidadeAtiva?.nome || ""} — cada unidade tem sua configuração fiscal.`}
        action={<Btn onClick={() => setEmitir(true)} disabled={!ativa}><Plus size={16} /> Emitir nota</Btn>}
      />

      <div style={{ display: "flex", gap: 9, alignItems: "flex-start", background: ativa ? C.greenPale : C.amberPale, border: `1px solid ${ativa ? C.green : C.amber}40`, borderRadius: 12, padding: "10px 14px", marginBottom: 18, fontSize: 12.5, color: C.text2 }}>
        <ShieldCheck size={16} color={ativa ? C.green : C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          {ativa
            ? <>Emissão ativa · {cfg?.municipio || ""} · {cfg?.emissor === "bhiss" ? "BHISS (municipal)" : "NFS-e Nacional"} · <b style={{ color: cfg?.ambiente === "producao" ? C.amber : C.teal }}>{cfg?.ambiente === "producao" ? "Produção" : "Produção restrita (testes)"}</b>. O certificado fica no Vault, nunca no app.</>
            : "Configure os dados fiscais desta unidade (aba Configuração) e ative a emissão para emitir notas."}
          {ativa && !cfg?.certificadoEnviadoEm && (cfg?.ambiente === "producao"
            ? <> <b style={{ color: C.red }}>Sem certificado digital: a emissão em Produção é recusada até você enviar o certificado A1.</b></>
            : <> Sem certificado digital: as notas saem <b>simuladas</b> (teste, sem valor fiscal e sem e-mail ao cliente).</>)}
        </span>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, borderBottom: `1px solid ${C.border2}` }}>
        {[["notas", "Notas emitidas"], ["config", "Configuração fiscal"]].map(([id, lb]) => (
          <button key={id} onClick={() => setAba(id)} className="cw-btn"
            style={{ padding: "9px 4px", marginRight: 14, fontSize: 14, fontWeight: 600, color: aba === id ? C.cafe : C.text3, borderBottom: `2px solid ${aba === id ? C.cafe : "transparent"}`, borderRadius: 0 }}>
            {lb}
          </button>
        ))}
      </div>

      {aba === "notas" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 16, marginBottom: 18 }}>
            <Kpi label="Notas emitidas" valor={notas.filter((n) => n.status === "autorizada").length} icon={Receipt} cor={C.teal} />
            <Kpi label="Faturado (NFS-e)" valor={fmt(faturado)} icon={Coins} cor={C.cafe} />
            <Kpi label={`ISS Destacado nas Notas · ${anoIss}`} valor={fmt(iss.destacado)} icon={Percent} cor={C.amber} ajuda="Imposto que consta nas notas autorizadas. É o devido sobre o faturado, não o que já foi pago." />
            {veLancamentos && <Kpi label={`ISS Recolhido (Guias Pagas) · ${anoIss}`} valor={fmt(iss.recolhido)} icon={Percent} cor={C.teal} ajuda={iss.guias ? `${iss.guias} guia(s) paga(s) com subcategoria ISS em Contas a Pagar.` : "Nenhuma guia de ISS paga. No Simples Nacional o ISS vai dentro do DAS, sem guia separada."} />}
          </div>
          {notas.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
              <div style={{ position: "relative", display: "flex", alignItems: "center", flex: "1 1 240px", minWidth: 200 }}>
                <Search size={15} style={{ position: "absolute", left: 10, color: C.text4, pointerEvents: "none" }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por tomador ou nº da nota…" style={{ ...inp, paddingLeft: 32 }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <label style={{ fontSize: 12, color: C.text3, whiteSpace: "nowrap" }}>Emissão</label>
                <input type="date" value={emiDe} onChange={(e) => setEmiDe(e.target.value)} aria-label="Emitida de" style={{ ...inp, width: "auto", padding: "7px 10px" }} />
                <span style={{ color: C.text4 }}>–</span>
                <input type="date" value={emiAte} onChange={(e) => setEmiAte(e.target.value)} aria-label="Emitida até" style={{ ...inp, width: "auto", padding: "7px 10px" }} />
              </div>
              {filtroAtivo && (
                <button onClick={limparFiltros} className="cw-btn" style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, color: C.text3, border: `1px solid ${C.border}` }}><XCircle size={14} /> Limpar</button>
              )}
              <span style={{ fontSize: 12.5, color: C.text3, marginLeft: "auto", whiteSpace: "nowrap" }}>{notasFiltradas.length} de {notas.length}</span>
            </div>
          )}
          {notas.length === 0 ? (
            <Card><Empty icon={FileText} title="Nenhuma nota emitida" sub="Emita a primeira NFS-e pelo botão Emitir nota." /></Card>
          ) : notasFiltradas.length === 0 ? (
            <Card><Empty icon={FileText} title="Nenhuma nota encontrada" sub="Ajuste a busca pelo tomador ou o período de emissão." /></Card>
          ) : (
            <Card style={{ padding: 0, overflow: "hidden" }}>
              {notasFiltradas.map((n, i) => {
                const st = STATUS[n.status] || STATUS.processando;
                return (
                  <div key={n.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "13px 18px", borderBottom: i < notasFiltradas.length - 1 ? `1px solid ${C.border2}` : "none", flexWrap: "wrap" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: C.tealPale, display: "grid", placeItems: "center", flexShrink: 0 }}><FileText size={19} color={C.teal} /></div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>NFS-e nº {n.numero}</span>
                        <Badge color={st.cor} bg={st.bg}>{st.label}</Badge>
                      </div>
                      <div style={{ fontSize: 11.5, color: C.text3 }}>{n.tomador} · {n.descricao} · {fmtData(n.emitidaEm)}</div>
                      {n.status === "simulada" && <div style={{ fontSize: 11, color: C.text4 }}>Nota de teste: não foi transmitida e não vale como documento fiscal.</div>}
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontFamily: serif, fontSize: 17 }}>{fmt(n.valor)}</div>
                      <div style={{ fontSize: 10.5, color: C.text4 }}>ISS {fmt(n.iss || 0)}</div>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button onClick={() => imprimirNota(n, unidadeAtiva?.nome)} title="PDF da nota (espelho)" aria-label={`PDF da nota ${n.numero || ""}`} className="cw-btn" style={{ color: C.cafe, padding: 6 }}><Download size={16} /></button>
                      {linkPortal(chaveDaNota(n)) && (
                        <a href={linkPortal(chaveDaNota(n))} target="_blank" rel="noreferrer" title="Abrir a nota oficial no Portal Nacional" aria-label={`Abrir a nota ${n.numero || ""} no Portal Nacional`} className="cw-btn" style={{ color: C.teal, padding: 6, display: "inline-flex" }}><ExternalLink size={16} /></a>
                      )}
                      {n.status === "autorizada" && (
                        <button onClick={() => store.cancelarNF(n.id)} title="Cancelar nota" className="cw-btn" style={{ color: C.red, padding: 6 }}><XCircle size={16} /></button>
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>
          )}
          <div style={{ fontSize: 12, color: C.text3, marginTop: 14, fontStyle: "italic", display: "flex", alignItems: "center", gap: 7 }}>
            <CheckCircle2 size={14} /> {cfg?.emitirAoReceber ? "Pagamentos confirmados pelo Asaas emitem a nota sozinhos (Configuração fiscal). A baixa manual de um lançamento não emite nota." : "A nota não sai sozinha na baixa de uma cobrança: emita aqui, na cobrança ou no lançamento pago. Para o Asaas emitir ao receber, ligue na Configuração fiscal."}{simuladas ? ` ${simuladas} nota(s) simulada(s) não entram nos totais.` : ""}
          </div>
        </>
      )}

      {aba === "config" && (
        <div style={{ display: "grid", gap: 16 }}>
          <CertificadoCard cfg={cfg} unidadeNome={unidadeAtiva?.nome} onEnviar={(d) => store.salvarCertificadoFiscal(activeUnit, d)} />
          <ConfigFiscal cfg={cfg} unidadeNome={unidadeAtiva?.nome} unidadeId={activeUnit} onSalvar={(d) => store.salvarConfigFiscal(activeUnit, d)} />
        </div>
      )}

      {emitir && (
        <Modal title="Emitir NFS-e" onClose={() => setEmitir(false)} maxWidth={480}>
          <EmitirNotaForm cfg={cfg} clientes={store.clientesDe(activeUnit)} onEmitir={(d) => store.emitirNFSe(activeUnit, d)} onFeito={() => setEmitir(false)} />
        </Modal>
      )}
    </div>
  );
}

function imprimirNota(n, unidadeNome) {
  const w = window.open("", "_blank");
  if (!w) { avisar.erro("O navegador bloqueou a janela. Libere os pop-ups deste site e tente de novo."); return; }
  w.document.write(htmlEspelho(n, unidadeNome));
  w.document.close();
  w.focus();
  w.print();
}

function Kpi({ label, valor, icon: Icon, cor, ajuda }) {
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 12.5, color: C.text3 }}>{label}</div>
          <div style={{ fontFamily: serif, fontSize: 23, color: C.text, marginTop: 4 }}>{valor}</div>
          {ajuda && <div style={{ fontSize: 11, color: C.text4, marginTop: 4, maxWidth: 240 }}>{ajuda}</div>}
        </div>
        <div style={{ width: 40, height: 40, borderRadius: 11, background: `${cor}16`, display: "grid", placeItems: "center" }}><Icon size={19} color={cor} /></div>
      </div>
    </Card>
  );
}

function EmitirNotaForm({ cfg, clientes = [], onEmitir, onFeito }) {
  const [f, setF] = useState({
    tomador: "", tomadorDoc: "", tomadorEmail: "", descricao: cfg?.descricaoServico || "", valor: "",
    tomadorCep: "", tomadorLogradouro: "", tomadorNumero: "", tomadorBairro: "", tomadorCidade: "", tomadorUf: "",
  });
  const [clienteId, setClienteId] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [detalhe, setDetalhe] = useState(null);
  /** Puxa o cadastro do cliente: o padrão nacional pede endereço do tomador. */
  const escolherCliente = (c) => {
    setClienteId(c?.id || "");
    if (!c) return;
    setF((s) => ({
      ...s, tomador: c.nome || "", tomadorDoc: c.cnpj || "", tomadorEmail: c.email || "",
      tomadorCep: c.cep || "", tomadorLogradouro: c.endereco || "", tomadorNumero: c.numero || "",
      tomadorBairro: c.bairro || "", tomadorCidade: c.cidade || "", tomadorUf: c.uf || "",
    }));
  };
  const emitir = async () => {
    if (!valido || enviando) return;
    setEnviando(true); setErro(""); setDetalhe(null);
    const r = await onEmitir({ ...f, valor: +f.valor });
    setEnviando(false);
    if (r?.erro) { setErro(r.erro); setDetalhe(r.detalhe ?? null); } else onFeito();
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const iss = (+f.valor || 0) * (cfg?.aliquotaISS || 0) / 100;
  const valido = f.tomador.trim() && +f.valor > 0;
  return (
    <>
      {clientes.length > 0 && <SelecionarCliente clientes={clientes} value={clienteId} onChange={escolherCliente} />}
      <Field label="Tomador (cliente)"><input value={f.tomador} onChange={set("tomador")} style={inp} placeholder="Nome / razão social" /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="CPF / CNPJ do tomador"><input value={f.tomadorDoc} onChange={set("tomadorDoc")} style={inp} placeholder="00.000.000/0001-00" /></Field>
        <Field label="E-mail (recebe a nota)"><input type="email" value={f.tomadorEmail} onChange={set("tomadorEmail")} style={inp} placeholder="cliente@email.com" /></Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 0.8fr", gap: 12 }}>
        <Field label="CEP do tomador"><input value={f.tomadorCep} onChange={set("tomadorCep")} style={inp} placeholder="00000-000" inputMode="numeric" /></Field>
        <Field label="Logradouro"><input value={f.tomadorLogradouro} onChange={set("tomadorLogradouro")} style={inp} placeholder="Rua / Av." /></Field>
        <Field label="Número"><input value={f.tomadorNumero} onChange={set("tomadorNumero")} style={inp} placeholder="100" /></Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 0.5fr", gap: 12 }}>
        <Field label="Bairro"><input value={f.tomadorBairro} onChange={set("tomadorBairro")} style={inp} /></Field>
        <Field label="Cidade"><input value={f.tomadorCidade} onChange={set("tomadorCidade")} style={inp} /></Field>
        <Field label="UF"><input value={f.tomadorUf} onChange={set("tomadorUf")} style={inp} maxLength={2} placeholder="MG" /></Field>
      </div>
      <Field label="Descrição do serviço"><input value={f.descricao} onChange={set("descricao")} style={inp} placeholder="Ex: Locação de sala / mensalidade coworking" /></Field>
      <Field label="Valor do serviço (R$)"><input type="number" min="0" step="0.01" value={f.valor} onChange={set("valor")} style={inp} placeholder="0,00" /></Field>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: C.text3, background: C.cream2, borderRadius: 9, padding: "9px 12px", marginBottom: 14 }}>
        <span>ISS ({cfg?.aliquotaISS || 0}%)</span><b style={{ color: C.cafe }}>{fmt(iss)}</b>
      </div>
      {erro && (
        <div role="alert" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 7, color: C.red, fontSize: 13 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} /> {erro}
          </div>
          {/* O que o governo respondeu, na íntegra: sem isto ninguém descobre
              qual campo da nota ele recusou. */}
          {detalhe != null && (
            <pre style={{ marginTop: 8, padding: 10, background: C.cream2, borderRadius: 9, fontSize: 11.5, color: C.text2, whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: 220, overflowY: "auto" }}>
              {typeof detalhe === "string" ? detalhe : JSON.stringify(detalhe, null, 2)}
            </pre>
          )}
        </div>
      )}
      <Btn style={{ width: "100%", justifyContent: "center", opacity: valido && !enviando ? 1 : 0.5 }} onClick={emitir}>
        <FileText size={16} /> {enviando ? "Emitindo…" : "Emitir NFS-e"}
      </Btn>
    </>
  );
}

function CertificadoCard({ cfg, unidadeNome, onEnviar }) {
  const [file, setFile] = useState(null);
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // {tipo:'ok'|'erro', texto}
  const jaTem = Boolean(cfg?.certificadoEnviadoEm);

  const enviar = () => {
    setMsg(null);
    if (!file?.url) return setMsg({ tipo: "erro", texto: "Anexe o arquivo .pfx do certificado." });
    if (!senha) return setMsg({ tipo: "erro", texto: "Informe a senha do certificado." });
    setBusy(true);
    Promise.resolve(onEnviar({ pfxBase64: file.url, senha }))
      .then((r) => {
        setMsg({ tipo: "ok", texto: r?.demo ? "Certificado recebido (modo demonstração — não foi transmitido)." : "Certificado salvo com segurança no cofre (Vault)." });
        setFile(null); setSenha("");
      })
      .catch((e) => setMsg({ tipo: "erro", texto: e.message || "Falha ao enviar o certificado." }))
      .finally(() => setBusy(false));
  };

  return (
    <Card style={{ maxWidth: 620 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ width: 38, height: 38, borderRadius: 10, background: C.tealPale, display: "grid", placeItems: "center" }}><KeyRound size={19} color={C.teal} /></div>
        <div>
          <div style={{ fontFamily: serif, fontSize: 18 }}>Certificado digital A1 · {unidadeNome}</div>
          <div style={{ fontSize: 12, color: C.text3 }}>Necessário para assinar e transmitir as notas (e-CNPJ).</div>
        </div>
      </div>

      {jaTem && (
        <div style={{ display: "flex", alignItems: "center", gap: 9, background: C.greenPale, border: `1px solid ${C.green}33`, borderRadius: 10, padding: "10px 13px", marginBottom: 14, fontSize: 12.5, color: C.text2 }}>
          <CheckCircle2 size={16} color={C.green} style={{ flexShrink: 0 }} />
          <span>
            Certificado ativo{cfg.certificadoTitular ? ` · ${cfg.certificadoTitular}` : ""}
            {cfg.certificadoValidade ? ` · válido até ${cfg.certificadoValidade.split("-").reverse().join("/")}` : ""}. Envie novamente só para substituir.
          </span>
        </div>
      )}

      <Field label="Arquivo do certificado (.pfx / .p12)">
        <FileInput value={file} onChange={setFile} accept=".pfx,.p12,application/x-pkcs12" label="Anexar certificado A1" />
      </Field>
      <Field label="Senha do certificado">
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} style={inp} placeholder="••••••••" autoComplete="off" />
      </Field>

      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", background: C.cream2, borderRadius: 10, padding: "9px 12px", fontSize: 11.5, color: C.text3, margin: "2px 0 14px" }}>
        <ShieldCheck size={14} color={C.teal} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>O arquivo é enviado direto ao backend e guardado <b>criptografado no Vault</b> — não fica no navegador nem no banco comum. A senha trafega apenas nesta gravação.</span>
      </div>

      {msg && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 12, color: msg.tipo === "ok" ? C.green : C.red }}>
          {msg.tipo === "ok" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />} {msg.texto}
        </div>
      )}

      <Btn style={{ width: "100%", justifyContent: "center", opacity: busy ? 0.6 : 1 }} onClick={() => !busy && enviar()}>
        <UploadCloud size={16} /> {busy ? "Enviando…" : jaTem ? "Substituir certificado" : "Enviar certificado"}
      </Btn>
    </Card>
  );
}

function ConfigFiscal({ cfg, unidadeNome, unidadeId, onSalvar }) {
  const [f, setF] = useState({
    municipio: cfg?.municipio || "", codigoMunicipio: cfg?.codigoMunicipio || "", uf: cfg?.uf || "MG", cnpj: cfg?.cnpj || "",
    inscricaoMunicipal: cfg?.inscricaoMunicipal || "", regime: cfg?.regime || "Simples Nacional",
    codigoServico: cfg?.codigoServico || "", descricaoServico: cfg?.descricaoServico || "",
    aliquotaISS: cfg?.aliquotaISS ?? 0,
    emissor: cfg?.emissor || "nacional",          // nacional (SEFIN) | bhiss (BH)
    ambiente: cfg?.ambiente || "homologacao",      // homologacao (testes) | producao
    emissaoAtiva: cfg?.emissaoAtiva ?? false,
    // NFS-e Nacional (códigos tributários — fixos por unidade)
    codigoTributacaoNacional: cfg?.codigoTributacaoNacional || "",
    codigoServicoMunicipal: cfg?.codigoServicoMunicipal || "",
    nbs: cfg?.nbs || "",
    regimeEspecial: regimeEspecialDaTela(cfg?.regimeEspecial),
    aliquotaSimples: cfg?.aliquotaSimples ?? 0,
    issRetido: cfg?.issRetido ?? false,
    exigibilidadeIss: cfg?.exigibilidadeIss || "exigivel",
    emitirAoReceber: cfg?.emitirAoReceber ?? false,   // desligado por padrão
  });
  const [maisFiscal, setMaisFiscal] = useState((cfg?.emissor || "nacional") === "nacional");
  const [salvo, setSalvo] = useState(false);
  const [testando, setTestando] = useState(false);
  const [teste, setTeste] = useState(null);
  const [cep, setCep] = useState("");
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [ultimoDps, setUltimoDps] = useState("");
  const [numSalvando, setNumSalvando] = useState(false);
  const [numMsg, setNumMsg] = useState(null); // { ok, texto }
  const salvarNumeracao = async () => {
    const n = Math.floor(Number(ultimoDps));
    if (!Number.isFinite(n) || n < 1) { setNumMsg({ ok: false, texto: "Informe um número inteiro ≥ 1." }); return; }
    setNumSalvando(true); setNumMsg(null);
    try {
      const r = await nfseApi.definirNumeracao(unidadeId, n);
      setNumMsg({ ok: true, texto: `Numeração salva: última DPS ${r.ultimo_numero} (série ${r.serie}). A próxima nota será a ${r.proximo}.` });
    } catch (e) { setNumMsg({ ok: false, texto: e.message || "Não foi possível salvar a numeração." }); }
    finally { setNumSalvando(false); }
  };
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setSalvo(false); };
  const onCnpj = (e) => {
    const v = e.target.value; setF((p) => ({ ...p, cnpj: v })); setSalvo(false);
    if (v.replace(/\D/g, "").length === 14) {
      setBuscandoCnpj(true);
      buscarCnpj(v).then((r) => { if (r) setF((p) => ({ ...p, municipio: p.municipio || r.municipio, uf: p.uf || r.uf, codigoMunicipio: p.codigoMunicipio || r.ibge })); }).finally(() => setBuscandoCnpj(false));
    }
  };
  const onCep = (e) => {
    const v = e.target.value; setCep(v);
    if (v.replace(/\D/g, "").length === 8) {
      setBuscandoCep(true);
      buscarCep(v).then((r) => { if (r) { setF((p) => ({ ...p, municipio: r.cidade || p.municipio, uf: r.uf || p.uf, codigoMunicipio: r.ibge || p.codigoMunicipio })); setSalvo(false); } }).finally(() => setBuscandoCep(false));
    }
  };
  const testar = () => {
    setTeste(null); setTestando(true);
    nfseApi.testar(unidadeId)
      .then((r) => setTeste(r))
      .catch((e) => setTeste({ erro: e.message }))
      .finally(() => setTestando(false));
  };

  return (
    <Card style={{ maxWidth: 620 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <div style={{ width: 38, height: 38, borderRadius: 10, background: C.cafePale, display: "grid", placeItems: "center" }}><Building2 size={19} color={C.cafe} /></div>
        <div>
          <div style={{ fontFamily: serif, fontSize: 18 }}>Configuração fiscal · {unidadeNome}</div>
          <div style={{ fontSize: 12, color: C.text3 }}>Dados usados na emissão das NFS-e desta unidade.</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
        <Btn variant="ghost" onClick={() => !testando && testar()} style={{ opacity: testando ? 0.6 : 1 }}>
          <ShieldCheck size={15} /> {testando ? "Testando…" : "Testar conexão / convênio"}
        </Btn>
        <span style={{ fontSize: 11.5, color: C.text4 }}>Consulta o convênio no mesmo serviço nacional usado para emitir notas. Não emite nota.</span>
      </div>
      {teste && (
        <div style={{ background: C.cream2, borderRadius: 10, padding: 12, marginBottom: 14, fontSize: 12 }}>
          {teste.erro ? (
            <div style={{ color: C.red, display: "flex", alignItems: "center", gap: 6 }}><AlertTriangle size={14} /> {teste.erro}</div>
          ) : (
            <>
              <div style={{ marginBottom: 6, color: C.text3 }}>
                Município <b>{teste.codMun}</b> · ambiente <b>{teste.ambiente}</b> · certificado {teste.temCertificado ? (teste.certificadoMtls ? "configurado para mTLS" : "presente, sem chave pronta para a conexão") : "ausente"}
              </div>
              {(teste.resultados || []).map((r, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderTop: i ? `1px solid ${C.border2}` : "none" }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, background: r.status && r.status !== 0 ? (r.ok ? C.green : C.amber) : C.red }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: C.text2 }}>{r.rotulo || r.base}</div>
                    {!r.ok && r.erro && <div style={{ fontSize: 10.5, color: C.text3 }}>{r.erro}</div>}
                    {r.detalhe && <code style={{ fontSize: 10, color: C.text4, wordBreak: "break-word" }}>{r.detalhe}</code>}
                  </div>
                  <b style={{ color: r.ok ? C.green : C.text3 }}>{r.status || "sem resposta"}</b>
                </div>
              ))}
              <div style={{ marginTop: 6, color: C.text4, fontSize: 11 }}>
                Verde = consulta concluída. Âmbar = o serviço respondeu com erro; confira a configuração. Vermelho = a conexão não foi concluída. Se a linha sem certificado responde e a com certificado não, o problema é o certificado; se nenhuma responde, o servidor não alcança o SEFIN.
              </div>
            </>
          )}
        </div>
      )}

      <Field label="CEP (preenche município, UF e código IBGE)">
        <input value={cep} onChange={onCep} style={inp} placeholder="00000-000" inputMode="numeric" aria-label="CEP para autopreencher endereço fiscal" />
        {buscandoCep && <div style={{ fontSize: 10.5, color: C.text4, marginTop: 3 }}>Buscando CEP…</div>}
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1.7fr 1fr 64px", gap: 12 }}>
        <Field label="Município"><input value={f.municipio} onChange={set("municipio")} style={inp} placeholder="Ex: Belo Horizonte" /></Field>
        <Field label="Código IBGE (cLocEmi)"><input value={f.codigoMunicipio} onChange={set("codigoMunicipio")} style={inp} placeholder="3106200" inputMode="numeric" /></Field>
        <Field label="UF"><input value={f.uf} onChange={set("uf")} style={inp} maxLength={2} /></Field>
      </div>
      <div style={{ fontSize: 11, color: C.text4, margin: "-4px 0 10px" }}>
        Código IBGE de 7 dígitos do município emissor (obrigatório no padrão nacional). Belo Horizonte = <b>3106200</b>.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <Field label="CNPJ do prestador"><input value={f.cnpj} onChange={onCnpj} style={inp} placeholder="00.000.000/0001-00" />{buscandoCnpj && <div style={{ fontSize: 10.5, color: C.text4, marginTop: 3 }}>Buscando CNPJ…</div>}</Field>
        <Field label="Inscrição Municipal (CCM)"><input value={f.inscricaoMunicipal} onChange={set("inscricaoMunicipal")} style={inp} placeholder="0000000/000-0" /></Field>
        <Field label="Regime tributário">
          <select value={f.regime} onChange={set("regime")} style={inp}>{REGIMES.map((r) => <option key={r}>{r}</option>)}</select>
        </Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 90px", gap: 12 }}>
        <Field label="Cód. serviço (LC 116)"><input value={f.codigoServico} onChange={set("codigoServico")} style={inp} placeholder="08.01" /></Field>
        <Field label="Descrição do serviço"><input value={f.descricaoServico} onChange={set("descricaoServico")} style={inp} placeholder="Locação de espaço / coworking" /></Field>
        <Field label="ISS (%)"><input type="number" min="0" step="0.01" value={f.aliquotaISS} onChange={(e) => { setF({ ...f, aliquotaISS: +e.target.value }); setSalvo(false); }} style={inp} /></Field>
      </div>

      {/* Códigos do NFS-e Nacional (fixos por unidade) */}
      <button type="button" onClick={() => setMaisFiscal((v) => !v)}
        style={{ background: "none", border: "none", color: C.cafe, fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: "2px 0 8px" }}>
        {maisFiscal ? "− Ocultar" : "+ Mostrar"} códigos do NFS-e Nacional (com o contador)
      </button>
      {maisFiscal && (
        <div style={{ background: C.cream2, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Cód. Tributação Nacional"><input value={f.codigoTributacaoNacional} onChange={set("codigoTributacaoNacional")} style={inp} placeholder="ex: 080101" /></Field>
            <Field label="Cód. Serviço Municipal"><input value={f.codigoServicoMunicipal} onChange={set("codigoServicoMunicipal")} style={inp} placeholder="código da prefeitura" /></Field>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <Field label="NBS"><input value={f.nbs} onChange={set("nbs")} style={inp} placeholder="ex: 1.0601" /></Field>
            <Field label="Alíq. Simples (%)"><input type="number" min="0" step="0.0001" value={f.aliquotaSimples} onChange={(e) => { setF({ ...f, aliquotaSimples: +e.target.value }); setSalvo(false); }} style={inp} /></Field>
            <Field label="Regime especial">
              <select value={f.regimeEspecial} onChange={set("regimeEspecial")} style={inp}>
                {REGIMES_ESPECIAIS.map(([v, lb]) => <option key={v} value={v}>{lb}</option>)}
              </select>
            </Field>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Exigibilidade do ISSQN">
              <select value={f.exigibilidadeIss} onChange={set("exigibilidadeIss")} style={inp}>
                {[["exigivel", "Exigível"], ["suspensa", "Suspensa"], ["imune", "Imune"], ["exportacao", "Exportação"], ["nao_incidencia", "Não incidência"]].map(([v, lb]) => <option key={v} value={v}>{lb}</option>)}
              </select>
            </Field>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.text2, alignSelf: "end", paddingBottom: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={f.issRetido} onChange={(e) => { setF({ ...f, issRetido: e.target.checked }); setSalvo(false); }} />
              ISSQN retido pelo tomador
            </label>
          </div>
          <div style={{ fontSize: 11, color: C.text4 }}>Preencha estes códigos com o seu contador — eles são fixos para o serviço de locação/coworking e entram em todas as notas.</div>
        </div>
      )}
      <Field label="Emissor / padrão da nota">
        <div style={{ display: "flex", gap: 8 }}>
          {[["nacional", "NFS-e Nacional (padrão)"], ["bhiss", "Sistema municipal (BHISS · BH)"]].map(([v, lb]) => (
            <button key={v} type="button" onClick={() => { setF({ ...f, emissor: v }); setSalvo(false); }}
              style={{ flex: 1, padding: "10px 8px", borderRadius: 10, fontFamily: sans, fontSize: 12.5, fontWeight: 600, border: `1px solid ${f.emissor === v ? C.teal : C.border}`, background: f.emissor === v ? C.tealPale : C.white, color: f.emissor === v ? C.teal : C.text2 }}>
              {lb}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Ambiente">
        <div style={{ display: "flex", gap: 8 }}>
          {[["homologacao", "Produção restrita (testes)", C.teal], ["producao", "Produção (vale fiscalmente)", C.amber]].map(([v, lb, cor]) => (
            <button key={v} type="button" onClick={() => { setF({ ...f, ambiente: v }); setSalvo(false); }}
              style={{ flex: 1, padding: "10px 8px", borderRadius: 10, fontFamily: sans, fontSize: 12.5, fontWeight: 600, border: `1px solid ${f.ambiente === v ? cor : C.border}`, background: f.ambiente === v ? `${cor}14` : C.white, color: f.ambiente === v ? cor : C.text2 }}>
              {lb}
            </button>
          ))}
        </div>
      </Field>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", background: f.ambiente === "producao" ? C.amberPale : C.tealPale, border: `1px solid ${(f.ambiente === "producao" ? C.amber : C.teal)}33`, borderRadius: 10, padding: "9px 12px", fontSize: 11.5, color: C.text2, marginBottom: 12 }}>
        {f.ambiente === "producao"
          ? <><AlertTriangle size={14} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} /><span><b>Atenção:</b> em Produção as notas têm <b>valor fiscal real</b> (vão para a Receita/prefeitura). Use <b>Produção restrita</b> para testar antes — as notas de teste não têm validade fiscal.</span></>
          : <><ShieldCheck size={14} color={C.teal} style={{ flexShrink: 0, marginTop: 1 }} /><span>Em <b>Produção restrita</b> você testa a emissão ponta a ponta (assinatura, transmissão) sem gerar nota com valor fiscal. Comece sempre por aqui.</span></>}
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600, color: C.text, margin: "2px 0 14px", cursor: "pointer" }}>
        <input type="checkbox" checked={f.emissaoAtiva} onChange={(e) => { setF({ ...f, emissaoAtiva: e.target.checked }); setSalvo(false); }} />
        Emissão fiscal ativa nesta unidade
      </label>
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5, fontWeight: 600, color: C.text, margin: "-4px 0 6px", cursor: "pointer" }}>
        <input type="checkbox" checked={f.emitirAoReceber} onChange={(e) => { setF({ ...f, emitirAoReceber: e.target.checked }); setSalvo(false); }} style={{ marginTop: 3 }} />
        Emitir a nota automaticamente quando o pagamento for confirmado (Asaas)
      </label>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", background: f.emitirAoReceber ? C.amberPale : C.cream2, borderRadius: 10, padding: "9px 12px", fontSize: 11.5, color: C.text2, marginBottom: 14 }}>
        <AlertTriangle size={14} color={f.emitirAoReceber ? C.amber : C.text4} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Só funciona com <b>certificado digital enviado</b>, <b>emissão ativa</b> e ambiente em <b>Produção</b>: a nota sai de verdade, com valor fiscal, no valor pago e com o CPF/CNPJ da cobrança. Uma nota por pagamento. Se não der para emitir, o pagamento é confirmado normalmente e a equipe recebe um e-mail com o motivo.
          {f.emitirAoReceber && (!f.emissaoAtiva || f.ambiente !== "producao" || !cfg?.certificadoEnviadoEm) && <b style={{ color: C.red }}> Hoje não vai emitir: {[!cfg?.certificadoEnviadoEm && "falta o certificado", !f.emissaoAtiva && "a emissão está inativa", f.ambiente !== "producao" && "o ambiente não é Produção"].filter(Boolean).join(", ")}.</b>}
        </span>
      </div>
      <div style={{ background: C.cream2, borderRadius: 12, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>Numeração da DPS</div>
        <div style={{ fontSize: 11.5, color: C.text3, marginBottom: 10 }}>
          Se esta empresa já emitiu NFS-e pelo portal nacional (por outro sistema), informe o <b>número da última DPS emitida</b> para a próxima continuar daí e não colidir (erro E0014). A numeração nunca retrocede.
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input type="number" min="1" step="1" value={ultimoDps} onChange={(e) => setUltimoDps(e.target.value)} style={{ ...inp, maxWidth: 180 }} placeholder="Ex: 507" inputMode="numeric" aria-label="Número da última DPS emitida" />
          <Btn variant="ghost" disabled={numSalvando || !nfseApi.configured} onClick={salvarNumeracao}>{numSalvando ? "Salvando…" : "Salvar numeração"}</Btn>
        </div>
        {numMsg && <div role="status" style={{ fontSize: 11.5, marginTop: 8, color: numMsg.ok ? C.green : C.red }}>{numMsg.texto}</div>}
      </div>
      <Btn style={{ width: "100%", justifyContent: "center" }} onClick={() => { onSalvar(f); setSalvo(true); }}>
        <SlidersHorizontal size={16} /> {salvo ? "Configuração salva" : "Salvar configuração fiscal"}
      </Btn>
    </Card>
  );
}
