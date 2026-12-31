import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmar } from "../lib/dialogos.js";
import { AlertTriangle, Download, FileText, MessageSquare, Receipt, Search, Send } from "lucide-react";
import { Card, Badge, Btn, Empty } from "../components/ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { hojeBRT } from "../lib/recebimentosOnline.js";
import { brDeISO } from "../lib/inadimplencia.js";
import { montarFaturamento, filtrar, resumir, resumirNotas, contratosPrazoEncerrado, dataPelaBase } from "../lib/faturamento.js";
import { confrontoDoMes } from "../lib/faturamentoConfronto.js";
import ConfrontoFaturamento from "../components/ConfrontoFaturamento.jsx";
import { Th, Paginacao } from "../components/TabelaUx.jsx";
import { usePersistente } from "../lib/usePersistente.js";
import { ordenar, paginar } from "../lib/tabela.js";
import { fetchEnviosFaturamentoDb } from "../lib/supabaseDb.js";
import { boletosApi } from "../lib/boletosApi.js";
import { asaasApi } from "../lib/asaasApi.js";

// Tudo que foi faturado no mês: boletos e cobranças do Asaas, com o e-mail, o
// pagamento e a nota de cada um. O reenvio é sempre um clique, um título por vez.

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const EMAIL = {
  confirmou: { rotulo: "Confirmou", cor: C.green },
  abriu: { rotulo: "Abriu", cor: C.teal },
  enviado: { rotulo: "Enviado", cor: C.blue },
  falhou: { rotulo: "Falhou", cor: C.red },
  sem_registro: { rotulo: "Sem registro de envio", cor: C.amber },
  indisponivel: { rotulo: "Não foi possível consultar", cor: C.text3 },
};
const SITUACOES = [
  ["todas", "Todas as situações"], ["recebido", "Recebido"], ["aberto", "Em aberto"],
  ["vencido", "Vencido"], ["nao_receberam", "Não receberam o e-mail"],
  ["sem_nota", "Sem nota fiscal"], ["nota_falha", "Nota com falha"], ["nota_processando", "Nota processando"],
];

const BASE_FRASE = { vencimento: "vencendo", emissao: "emitida", pagamento: "paga", competencia: "com competência" };
const BASES = { vencimento: "por vencimento", emissao: "por emissão", pagamento: "por pagamento", competencia: "por competência" };

const diaBR = (iso) => {
  if (!iso) return "";
  const s = String(iso);
  return brDeISO(s.length > 10 ? hojeBRT(new Date(s)) : s);
};
const soDigitos = (s) => String(s || "").replace(/\D/g, "");

function textoPagamento(p) {
  if (p.estado === "pago") return p.em ? `Pago em ${diaBR(p.em)}` : "Pago";
  if (p.estado === "vencido") return p.dias > 0 ? `Vencido há ${p.dias} dia${p.dias > 1 ? "s" : ""}` : "Vencido";
  return "Em aberto";
}
const NOTA = { emitida: "Emitida", processando: "Processando", falha: "Falha na emissão", sem_nota: "Sem nota" };
// Colunas que ordenam. Pagamento ordena pela situação e, dentro dela, pelos dias de atraso.
const COLUNAS = {
  cliente: { valor: (t) => t.cliente },
  valor: { valor: (t) => t.valor, tipo: "numero" },
  vence: { valor: (t) => t.vencimento, tipo: "data" },
  forma: { valor: (t) => t.forma },
  email: { valor: (t) => t.email.estado },
  pagamento: { valor: (t) => (t.pagamento.estado === "vencido" ? 1000 + t.pagamento.dias : t.pagamento.estado === "aberto" ? 500 : 0), tipo: "numero" },
  nota: { valor: (t) => t.notaEstado },
};
const COR_PAGAMENTO = { pago: C.green, aberto: C.text2, vencido: C.red };

export default function Faturamento({ store, activeUnit, clientes = [], lancamentos = [] }) {
  const hoje = hojeBRT();
  // Filtros, ordem e tamanho da página ficam guardados: sair da aba e voltar não zera a tela.
  const [filtros, setFiltros] = usePersistente("faturamento:filtros", {
    ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) - 1, base: "vencimento", situacao: "todas", busca: "",
  });
  const [ordem, setOrdem] = usePersistente("faturamento:ordem", { coluna: "", direcao: "asc" });
  const [tamanho, setTamanho] = usePersistente("faturamento:tamanho", 25);
  const [pagina, setPagina] = useState(1);
  const { ano, mes, base, situacao, busca } = filtros;
  const muda = (campo) => (v) => { setFiltros((f) => ({ ...f, [campo]: typeof v === "function" ? v(f[campo]) : v })); setPagina(1); };
  const setAno = muda("ano"), setMes = muda("mes"), setBase = muda("base"), setSituacao = muda("situacao"), setBusca = muda("busca");
  const filtrado = situacao !== "todas" || busca !== "";
  // undefined = carregando · null = não deu para consultar · [] = sem envios
  const [envios, setEnvios] = useState(undefined);
  const [ocupado, setOcupado] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [verEncerrados, setVerEncerrados] = useState(false);

  const carregarEnvios = useCallback(() => fetchEnviosFaturamentoDb(activeUnit), [activeUnit]);
  useEffect(() => {
    let vivo = true;
    setEnvios(undefined);
    setAviso(null);
    carregarEnvios().then((r) => { if (vivo) setEnvios(r); });
    return () => { vivo = false; };
  }, [carregarEnvios]);

  const boletos = store.boletosDe(activeUnit);
  const cobrancas = store.cobrancasDe(activeUnit);
  const notas = store.notasFiscaisDe(activeUnit);
  const contratos = store.contratosDe(activeUnit);

  const titulos = useMemo(
    () => montarFaturamento({ boletos, cobrancas, lancamentos, notas, envios: envios === undefined ? null : envios, hoje }),
    [boletos, cobrancas, lancamentos, notas, envios, hoje],
  );
  // os cartões resumem o mês inteiro; a tabela ainda aplica situação e busca
  const doMes = useMemo(() => filtrar(titulos, { ano, mes, base }), [titulos, ano, mes, base]);
  const resumo = useMemo(() => resumir(doMes), [doMes]);
  const filtradosDoMes = useMemo(() => filtrar(titulos, { ano, mes, base, situacao, busca }), [titulos, ano, mes, base, situacao, busca]);
  const visiveis = useMemo(() => ordenar(filtradosDoMes, ordem.coluna, ordem.direcao, COLUNAS), [filtradosDoMes, ordem]);
  const pag = useMemo(() => paginar(visiveis, pagina, tamanho), [visiveis, pagina, tamanho]);
  const confronto = useMemo(() => confrontoDoMes({ contratos, titulos, ano, mes, base }), [contratos, titulos, ano, mes, base]);
  const notasResumo = useMemo(() => resumirNotas(doMes), [doMes]);
  // Contrato "ativo" que passou do prazo não gera mais parcela: o boleto que sair dele não tem onde ser baixado.
  const prazoEncerrado = useMemo(() => contratosPrazoEncerrado(contratos, { ano, mes }), [contratos, ano, mes]);

  const anos = useMemo(() => {
    const s = new Set([Number(hoje.slice(0, 4)), ano]);
    for (const t of titulos) {
      const a = Number(String(dataPelaBase(t, base)).slice(0, 4));
      if (a > 2000) s.add(a);
    }
    return [...s].sort();
  }, [titulos, base, ano, hoje]);

  const telefoneDe = (t) => {
    const doc = soDigitos(t.documento), em = t.destinatario.toLowerCase();
    return clientes.find((c) => (doc && soDigitos(c.documento) === doc) || (em && String(c.email || "").toLowerCase() === em))?.telefone || "";
  };
  const linkWhats = (t) => {
    const tel = soDigitos(telefoneDe(t));
    if (!tel) return null;
    const msg = `Olá ${t.cliente}! Segue a cobrança do CafeWorking de ${fmt(t.valor)}, com vencimento em ${brDeISO(t.vencimento)}.${t.pdfUrl ? ` ${t.pdfUrl}` : ""}`;
    return `https://wa.me/${tel.length <= 11 ? "55" + tel : tel}?text=${encodeURIComponent(msg)}`;
  };

  const reenviar = async (t) => {
    if (ocupado) return;
    let email = t.destinatario;
    if (!email) {
      email = (window.prompt(`${t.cliente} não tem e-mail neste título. Para qual e-mail enviar?`) || "").trim();
      if (!email) return;
    } else if (!await confirmar(`Reenviar a cobrança de ${fmt(t.valor)} (vence ${brDeISO(t.vencimento)}) de ${t.cliente} para ${email}?`)) {
      return;
    }
    setOcupado(t.chave);
    setAviso(null);
    try {
      const api = t.origem === "boleto" ? boletosApi : asaasApi;
      if (!api.configured) throw new Error("O reenvio só funciona com o sistema conectado.");
      const r = t.origem === "boleto"
        ? await boletosApi.reenviarEmail(t.id, email)
        : await asaasApi.reenviarCobranca(t.id, email);
      if (r?.ok === false) throw new Error(r.detalhe || "Não foi possível reenviar.");
      const novos = await carregarEnvios();
      setEnvios(novos);
      setAviso({ t: "ok", m: `Reenvio para ${email} solicitado. O resultado aparece na coluna E-mail.` });
    } catch (e) {
      setAviso({ t: "erro", m: e.message || "Não foi possível reenviar." });
    } finally {
      setOcupado(null);
    }
  };

  const exportar = async () => {
    try {
      const XLSX = await import("xlsx");
      const aoa = [
        ["Cliente", "CPF/CNPJ", "Valor", "Vencimento", "Emissão", "Forma", "E-mail", "Situação do e-mail", "Enviado/aberto em", "Pagamento", "Nota fiscal", "Situação da nota", "Competência"],
        ...visiveis.map((t) => [
          t.cliente, t.documento, t.valor, brDeISO(t.vencimento), diaBR(t.emissao), t.forma, t.destinatario,
          EMAIL[t.email.estado].rotulo, diaBR(t.email.em), textoPagamento(t.pagamento), t.nota?.numero || "",
          NOTA[t.notaEstado] || "", t.competencia ? t.competencia.slice(0, 7).split("-").reverse().join("/") : "",
        ]),
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Faturamento");
      XLSX.writeFile(wb, `faturamento-${ano}-${String(mes + 1).padStart(2, "0")}.xlsx`);
    } catch {
      setAviso({ t: "erro", m: "Não foi possível gerar o Excel. Tente de novo." });
    }
  };

  const carregando = envios === undefined;
  const cartoes = [
    { id: "todas", rotulo: "Faturado", valor: fmt(resumo.faturado), sub: `${doMes.length} título${doMes.length === 1 ? "" : "s"}`, cor: C.cafe },
    { id: "recebido", rotulo: "Recebido", valor: fmt(resumo.recebido), cor: C.green },
    { id: "aberto", rotulo: "Em aberto", valor: fmt(resumo.aberto), cor: C.teal },
    { id: "vencido", rotulo: "Vencido", valor: fmt(resumo.vencido), cor: C.red },
    {
      id: "nao_receberam", rotulo: "Não receberam", cor: C.amber,
      valor: carregando ? "…" : envios === null ? "—" : String(resumo.naoReceberam.clientes),
      sub: carregando ? "consultando e-mails" : envios === null ? "não foi possível consultar" : `cliente${resumo.naoReceberam.clientes === 1 ? "" : "s"} · ${resumo.naoReceberam.qtd} em aberto`,
    },
  ];

  const td = { padding: "10px 12px", fontSize: 12.5, borderTop: `1px solid ${C.border2}`, verticalAlign: "top" };
  const acao = { padding: 6, display: "inline-flex", borderRadius: 7 };

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Faturamento CafeWorking</div>
        <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 720 }}>
          Contratado, faturado e recebido do mês, por boleto ou pelo Asaas: se o cliente recebeu o e-mail, se pagou e se a nota saiu. Filtre por vencimento, emissão, pagamento ou competência.
        </div>
      </div>

      <Card style={{ padding: 12, marginBottom: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="Mês" value={mes} onChange={(e) => setMes(Number(e.target.value))} style={{ ...inp, width: "auto", flex: "0 1 150px" }}>
          {MESES.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <select aria-label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} style={{ ...inp, width: "auto", flex: "0 1 100px" }}>
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select aria-label="Contar o mês por" value={base} onChange={(e) => setBase(e.target.value)} style={{ ...inp, width: "auto", flex: "0 1 180px" }}>
          <option value="vencimento">Por vencimento</option>
          <option value="emissao">Por emissão</option>
          <option value="pagamento">Por pagamento</option>
          <option value="competencia">Por competência</option>
        </select>
        <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)} style={{ ...inp, width: "auto", flex: "0 1 210px" }}>
          {SITUACOES.map(([id, r]) => <option key={id} value={id}>{r}</option>)}
        </select>
        <div style={{ position: "relative", flex: "1 1 200px" }}>
          <Search size={15} color={C.text3} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }} />
          <input aria-label="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente ou CNPJ" style={{ ...inp, width: "100%", paddingLeft: 34 }} />
        </div>
        {filtrado && <Btn variant="ghost" onClick={() => { setFiltros((f) => ({ ...f, situacao: "todas", busca: "" })); setPagina(1); }}>Limpar Filtros</Btn>}
        <Btn variant="soft" onClick={exportar} disabled={!visiveis.length}><Download size={15} /> Exportar Excel</Btn>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 14 }}>
        {cartoes.map((c) => (
          <button
            key={c.id}
            type="button"
            className="cw-card cw-lift"
            aria-pressed={situacao === c.id}
            onClick={() => setSituacao(situacao === c.id ? "todas" : c.id)}
            style={{
              textAlign: "left", background: "#fff", borderRadius: 14, padding: "13px 15px",
              border: `1px solid ${C.border2}`, borderLeft: `4px solid ${c.cor}`,
              outline: situacao === c.id && c.id !== "todas" ? `2px solid ${c.cor}` : "none",
            }}
          >
            <div style={{ fontSize: 12, color: C.text3 }}>{c.rotulo}</div>
            <div style={{ fontFamily: serif, fontSize: 21, color: c.cor }}>{c.valor}</div>
            {c.sub && <div style={{ fontSize: 11, color: C.text4 }}>{c.sub}</div>}
          </button>
        ))}
      </div>

      <ConfrontoFaturamento
        confronto={confronto}
        notas={notasResumo}
        mesTexto={`${MESES[mes]} de ${ano}, ${BASES[base]}`}
        situacaoNota={situacao}
        onSituacaoNota={setSituacao}
      />

      {prazoEncerrado.length > 0 && (
        <div style={{ background: C.amberPale, border: `1px solid ${C.amber}40`, borderRadius: 12, padding: "10px 14px", marginBottom: 14, fontSize: 12.5, color: C.text2 }}>
          <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
            <AlertTriangle size={16} color={C.amber} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              {prazoEncerrado.length === 1 ? "1 contrato ativo está" : `${prazoEncerrado.length} contratos ativos estão`} com o prazo encerrado antes de {MESES[mes].toLowerCase()} de {ano} e não geram mais parcela. Renove ou encerre em Contratos.
            </span>
            <button type="button" className="cw-btn" aria-expanded={verEncerrados} onClick={() => setVerEncerrados(!verEncerrados)} style={{ color: C.cafe, fontWeight: 600, fontSize: 12.5 }}>
              {verEncerrados ? "Ocultar" : "Ver Quais"}
            </button>
          </div>
          {verEncerrados && (
            <ul style={{ marginTop: 8, paddingLeft: 25, display: "grid", gap: 4 }}>
              {prazoEncerrado.map((c) => <li key={c.id}><b>{c.cliente}</b>{c.plano ? ` · ${c.plano}` : ""}{c.valorMensal ? ` · ${fmt(c.valorMensal)}` : ""}</li>)}
            </ul>
          )}
        </div>
      )}

      {aviso && (
        <div role={aviso.t === "erro" ? "alert" : "status"} style={{ fontSize: 12.5, color: aviso.t === "erro" ? C.red : C.green, marginBottom: 12 }}>{aviso.m}</div>
      )}

      {!visiveis.length ? (
        <Card>
          <Empty icon={Receipt} title="Nenhum título encontrado" sub={doMes.length ? "Ajuste a situação ou a busca para ver os outros títulos do mês." : `Não há boleto nem cobrança ${BASE_FRASE[base]} em ${MESES[mes].toLowerCase()} de ${ano} nesta unidade.`} />
        </Card>
      ) : (
        <Card style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {[["cliente", "CLIENTE"], ["valor", "VALOR"], ["vence", "VENCE"], ["forma", "FORMA"], ["email", "E-MAIL"], ["pagamento", "PAGAMENTO"], ["nota", "NOTA"]].map(([id, h]) => (
                  <Th key={id} id={id} ordem={ordem} onOrdem={(o) => { setOrdem(o); setPagina(1); }}>{h}</Th>
                ))}
                <Th>AÇÕES</Th>
              </tr>
            </thead>
            <tbody>
              {pag.itens.map((t) => {
                const e = EMAIL[carregando ? "indisponivel" : t.email.estado];
                const pago = t.pagamento.estado === "pago";
                const whats = pago ? null : linkWhats(t);
                return (
                  <tr key={t.chave} className="cw-row">
                    <td style={{ ...td, minWidth: 190 }}>
                      <div style={{ fontWeight: 600 }}>{t.cliente || "Sem nome"}</div>
                      {t.destinatario && <div style={{ fontSize: 11, color: C.text4, overflowWrap: "anywhere" }}>{t.destinatario}</div>}
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap", fontWeight: 600 }}>{fmt(t.valor)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{brDeISO(t.vencimento)}</td>
                    <td style={td}>{t.forma}</td>
                    <td style={td}>
                      {carregando ? <span style={{ color: C.text4 }}>Consultando…</span> : (
                        <>
                          <Badge color={e.cor}>{e.rotulo}</Badge>
                          {t.email.em && <div style={{ fontSize: 10.5, color: C.text4, marginTop: 3 }}>em {diaBR(t.email.em)}</div>}
                        </>
                      )}
                    </td>
                    <td style={{ ...td, color: COR_PAGAMENTO[t.pagamento.estado], whiteSpace: "nowrap" }}>{textoPagamento(t.pagamento)}</td>
                    <td style={td}>
                      {t.notaEstado === "falha" ? <Badge color={C.red}>Falha na emissão</Badge>
                        : t.notaEstado === "processando" ? <Badge color={C.amber}>Processando</Badge>
                        : !t.nota ? <span style={{ color: C.text4 }}>Sem nota</span>
                        : t.nota.pdfUrl ? <a href={t.nota.pdfUrl} target="_blank" rel="noreferrer" style={{ color: C.teal, textDecoration: "underline" }}>{t.nota.numero ? `Nº ${t.nota.numero}` : "Emitida"}</a>
                        : (t.nota.numero ? `Nº ${t.nota.numero}` : "Emitida")}
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      {!pago && (
                        <button type="button" className="cw-btn" onClick={() => reenviar(t)} disabled={!!ocupado} title="Reenviar por e-mail" aria-label={`Reenviar por e-mail a cobrança de ${t.cliente}`} style={{ ...acao, color: C.cafe }}>
                          <Send size={16} />
                        </button>
                      )}
                      {t.pdfUrl && (
                        <a className="cw-btn" href={t.pdfUrl} target="_blank" rel="noreferrer" title={t.origem === "boleto" ? "Abrir o boleto" : "Abrir a cobrança"} aria-label={`Abrir a cobrança de ${t.cliente}`} style={{ ...acao, color: C.teal }}>
                          <FileText size={16} />
                        </a>
                      )}
                      {whats && (
                        <a className="cw-btn" href={whats} target="_blank" rel="noreferrer" title="Cobrar por WhatsApp" aria-label={`Cobrar ${t.cliente} por WhatsApp`} style={{ ...acao, color: "#25863f" }}>
                          <MessageSquare size={16} />
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Paginacao p={pag} onPagina={setPagina} tamanho={tamanho} onTamanho={(n) => { setTamanho(n); setPagina(1); }} rotulo="títulos" />
        </Card>
      )}
    </div>
  );
}
