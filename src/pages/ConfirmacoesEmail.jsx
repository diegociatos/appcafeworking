import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmar } from "../lib/dialogos.js";
import { CheckCircle2, Eye, Mail, RefreshCw, Search, AlertCircle, Send } from "lucide-react";
import { Badge, Btn, Card, Empty } from "../components/ui.jsx";
import { notificacoesApi } from "../lib/notificacoesApi.js";
import { analisarFalhas, resumoComunicacoes, EVENTOS_COMUNICACAO, ROTULO_SITUACAO } from "../lib/comunicacoes.js";
import { hojeSP } from "../lib/financeiro.js";
import { C, inp } from "../lib/theme.js";

const horario = (valor) => valor ? new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
const estado = (item) => item.confirmed_at ? ["Recebimento confirmado", C.green]
  : item.opened_at ? ["Abertura detectada", C.teal]
  : item.status === "enviado" ? ["Enviado", C.blue]
  : item.status === "erro" ? ["Falha no envio", C.red]
  : item.status === "cancelado" ? ["Não enviado", C.text3]
  : ["Em processamento", C.amber];
const COR_SITUACAO = { reenviar: C.green, conferir: C.amber, ja_reenviado: C.blue, duplicada: C.text3, caducou: C.text3, corrigir_cadastro: C.red, nao_reenvia: C.text3 };
const BOLETO_ABERTO = new Set(["emitido", "registrado"]);

/** Central de comunicações: tudo o que o sistema mandou por e-mail, por que falhou e o que dá para reenviar sem duplicar. */
export default function ConfirmacoesEmail({ unidadeId, boletos = [] }) {
  const [itens, setItens] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [evento, setEvento] = useState("todos");
  const [filtro, setFiltro] = useState("todos");
  const [reenviando, setReenviando] = useState(() => new Set());
  const [aviso, setAviso] = useState("");
  const emLote = useRef(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    // Recentes (todos os tipos) + TODAS as falhas + enviados (para saber se uma falha já foi reenviada).
    // A lista só de recentes cortava nas 200 últimas e escondia as falhas antigas.
    const [recentes, falhas, enviados] = await Promise.all([
      notificacoesApi.listarDetalhado(unidadeId, 300),
      notificacoesApi.listarDetalhado(unidadeId, 1000, [], "erro"),
      notificacoesApi.listarDetalhado(unidadeId, 1000, [], "enviado"),
    ]);
    const porId = new Map();
    for (const n of [...enviados.itens, ...falhas.itens, ...recentes.itens]) porId.set(n.id, n);
    setItens([...porId.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))));
    setErro(recentes.erro || falhas.erro || enviados.erro);
    setCarregando(false);
  }, [unidadeId]);
  useEffect(() => { carregar(); }, [carregar]);

  // boleto ainda em aberto? (casa pela linha digitável gravada no aviso). Sem o boleto no app: não sei.
  const boletoAberto = useCallback((n) => {
    const linha = n.dados?.linhaDigitavel;
    const b = linha ? boletos.find((x) => x.linhaDigitavel === linha) : null;
    return b ? BOLETO_ABERTO.has(b.status) : undefined;
  }, [boletos]);

  const analises = useMemo(() => analisarFalhas(itens, { hoje: hojeSP(), boletoAberto }), [itens, boletoAberto]);
  const analisePorId = useMemo(() => new Map(analises.map((a) => [a.n.id, a])), [analises]);
  const resumo = useMemo(() => resumoComunicacoes(itens, analises), [itens, analises]);
  const prontos = analises.filter((a) => a.situacao === "reenviar");

  const filtrados = useMemo(() => itens.filter((n) => {
    if (evento !== "todos" && n.evento !== evento) return false;
    if (filtro === "falhas" && n.status !== "erro") return false;
    if (filtro === "reenviar" && analisePorId.get(n.id)?.situacao !== "reenviar") return false;
    if (filtro === "enviados" && n.status !== "enviado") return false;
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return !termo || `${n.cliente_nome || ""} ${n.destinatario || ""} ${n.assunto || ""}`.toLocaleLowerCase("pt-BR").includes(termo);
  }), [itens, evento, filtro, busca, analisePorId]);

  const reenviarUm = async (n) => {
    setReenviando((s) => new Set(s).add(n.id));
    const r = await notificacoesApi.reenviar(n.id);
    setReenviando((s) => { const novo = new Set(s); novo.delete(n.id); return novo; });
    return r;
  };
  const reenviar = async (a) => {
    if (emLote.current) return;
    if (!await confirmar(`Reenviar "${EVENTOS_COMUNICACAO[a.n.evento] || a.n.evento}" para ${a.n.cliente_nome || "o cliente"} <${a.n.destinatario}>?\n\nO sistema só envia se este aviso ainda não tiver sido enviado.`)) return;
    const r = await reenviarUm(a.n);
    setAviso(r.enviado ? `Reenviado para ${a.n.destinatario}.` : r.jaProcessado ? r.motivo : `Não foi possível reenviar: ${r.erro || "tente de novo em instantes"}.`);
    await carregar();
  };
  const reenviarProntos = async () => {
    if (emLote.current || !prontos.length) return;
    const exemplo = prontos.slice(0, 5).map((a) => `• ${a.n.cliente_nome || "Cliente"} <${a.n.destinatario}>`).join("\n");
    if (!await confirmar(`Reenviar ${prontos.length} aviso(s) que falharam e ainda não foram entregues?\n\n${exemplo}${prontos.length > 5 ? `\n… e mais ${prontos.length - 5}` : ""}\n\nCada um só sai uma vez: o sistema recusa o que já foi enviado.`)) return;
    emLote.current = true;
    let ok = 0, ja = 0, falhou = 0;
    for (const a of prontos) {
      const r = await reenviarUm(a.n);
      if (r.enviado) ok += 1; else if (r.jaProcessado) ja += 1; else falhou += 1;
      await new Promise((res) => setTimeout(res, 400)); // não estoura o limite do provedor
    }
    emLote.current = false;
    setAviso(`Reenvio concluído: ${ok} enviado(s)${ja ? `, ${ja} já tinham saído` : ""}${falhou ? `, ${falhou} falharam de novo` : ""}.`);
    await carregar();
  };

  return <div>
    <Card style={{ marginBottom: 16, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 23, margin: 0 }}>Central de Comunicações</h2>
          <p style={{ color: C.text3, fontSize: 13, margin: "7px 0 0" }}>Todos os e-mails enviados aos clientes, o motivo de cada falha e o que dá para reenviar sem duplicar.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {prontos.length > 0 && <Btn onClick={reenviarProntos} disabled={carregando || reenviando.size > 0}><Send size={15} /> Reenviar {prontos.length} pronto(s)</Btn>}
          <Btn variant="ghost" onClick={carregar} disabled={carregando}><RefreshCw size={15} /> {carregando ? "Atualizando…" : "Atualizar"}</Btn>
        </div>
      </div>
      <p style={{ background: C.cafePale, borderRadius: 10, padding: 12, color: C.text2, fontSize: 12.5, margin: "16px 0 0" }}>
        “Enviado” indica aceite pelo serviço de e-mail. “Abertura detectada” depende das imagens do e-mail; “Recebimento confirmado” aparece quando o cliente clica no botão de confirmação. Só entram no reenvio as falhas que o cliente ainda não recebeu e que continuam fazendo sentido (boleto já pago, lembrete e reserva antigos não voltam).
      </p>
    </Card>
    {aviso && <p role="status" style={{ background: C.cafePale, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: C.text2, margin: "0 0 14px" }}>{aviso}</p>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
      {[["Enviados", resumo.enviados, Mail, C.blue], ["Abertos", resumo.abertos, Eye, C.teal], ["Confirmados", resumo.confirmados, CheckCircle2, C.green], ["Falhas", resumo.falhas, AlertCircle, C.red], ["Prontos para reenviar", resumo.reenviaveis, Send, C.green]].map(([titulo, valor, Icon, cor]) =>
        <Card key={titulo} style={{ padding: 17 }}><Icon size={18} color={cor} /><div style={{ fontSize: 25, fontWeight: 700, color: cor, marginTop: 8 }}>{valor}</div><div style={{ color: C.text3, fontSize: 12 }}>{titulo}</div></Card>)}
    </div>
    {resumo.falhas > 0 && (
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Por que falharam</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          {resumo.porCausa.map((c) => <Badge key={c.causa} color={C.red}>{c.titulo}: {c.n}</Badge>)}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {Object.entries(resumo.porSituacao).map(([s, n]) => <Badge key={s} color={COR_SITUACAO[s]}>{ROTULO_SITUACAO[s]}: {n}</Badge>)}
        </div>
      </Card>
    )}
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: 16, borderBottom: `1px solid ${C.border}` }}>
        <div style={{ position: "relative", flex: "1 1 240px" }}><Search size={16} color={C.text3} style={{ position: "absolute", left: 11, top: 12 }} /><input aria-label="Buscar cliente ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente ou e-mail" style={{ ...inp, width: "100%", paddingLeft: 35 }} /></div>
        <select aria-label="Filtrar situação" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ ...inp, flex: "0 1 200px" }}>
          <option value="todos">Todas as situações</option><option value="falhas">Só falhas</option><option value="reenviar">Prontos para reenviar</option><option value="enviados">Só enviados</option>
        </select>
        <select aria-label="Filtrar tipo de e-mail" value={evento} onChange={(e) => setEvento(e.target.value)} style={{ ...inp, flex: "0 1 220px" }}><option value="todos">Todos os avisos</option>{Object.entries(EVENTOS_COMUNICACAO).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      </div>
      {erro && <p role="alert" style={{ color: C.red, padding: "0 16px" }}>{erro}</p>}
      {carregando ? <p role="status" style={{ padding: 20, color: C.text3 }}>Carregando envios…</p>
        : filtrados.length === 0 ? <Empty icon={Mail} title="Nenhum envio encontrado" sub={busca || evento !== "todos" || filtro !== "todos" ? "Ajuste os filtros para ver outros envios." : "Os e-mails desta unidade aparecerão aqui."} />
        : filtrados.slice(0, 300).map((n) => {
          const [rotulo, cor] = estado(n);
          const a = analisePorId.get(n.id);
          return <div key={n.id} style={{ padding: "15px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ minWidth: 200, flex: "1 1 250px" }}><div style={{ fontWeight: 700, fontSize: 14 }}>{n.cliente_nome || "Cliente"}</div><div style={{ color: C.text3, fontSize: 12, overflowWrap: "anywhere" }}>{n.destinatario}</div><div style={{ color: C.text2, fontSize: 12, marginTop: 4 }}>{EVENTOS_COMUNICACAO[n.evento] || n.evento}</div></div>
            <div style={{ flex: "1 1 270px", fontSize: 12, color: C.text3, display: "grid", gap: 2 }}><span>Registrado: {horario(n.created_at)}</span><span>Enviado: {horario(n.sent_at)}</span><span>Aberto: {horario(n.opened_at)}</span><span>Confirmado: {horario(n.confirmed_at)}</span></div>
            <div style={{ alignSelf: "center", display: "grid", gap: 6, justifyItems: "end" }}>
              <Badge color={cor}>{rotulo}</Badge>
              {a && <Badge color={COR_SITUACAO[a.situacao]}>{ROTULO_SITUACAO[a.situacao]}</Badge>}
              {a?.situacao === "reenviar" && <Btn variant="soft" onClick={() => reenviar(a)} disabled={reenviando.has(n.id) || carregando}><Send size={14} /> {reenviando.has(n.id) ? "Enviando…" : "Reenviar"}</Btn>}
            </div>
            {a && <div style={{ width: "100%", fontSize: 12, color: C.text2, display: "grid", gap: 2 }}>
              <span><b style={{ color: C.red }}>{a.causa.titulo}.</b> {a.causa.explicacao}</span>
              <span>{a.motivo}</span>
            </div>}
          </div>;
        })}
    </Card>
    {filtrados.length > 300 && <p style={{ color: C.text3, fontSize: 12, marginTop: 10 }}>Exibindo 300 de {filtrados.length}. Use os filtros para ver os demais.</p>}
  </div>;
}
