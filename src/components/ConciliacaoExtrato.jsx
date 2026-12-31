import { useRef, useState } from "react";
import { confirmar } from "../lib/dialogos.js";
import { Upload, Check, Landmark, AlertTriangle, Undo2, EyeOff } from "lucide-react";
import { Card, Badge, Btn, Field, Empty } from "./ui.jsx";
import { C, serif, fmt, inp } from "../lib/theme.js";
import { lerExtrato, separarNovos, montarMovimentos, analisarExtrato, resumoDoExtrato } from "../lib/extratoBancario.js";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const dataBR = (iso) => iso.split("-").reverse().join("/");
const ESTADO = { pendente: ["Pendente", C.amber], conciliado: ["Conciliado", C.green], ignorado: ["Ignorado", C.text3] };
const FILTROS = [["todos", "Todos"], ["sugestao", "Com sugestão"], ["sem", "Sem lançamento"], ["conciliado", "Conciliados"], ["ignorado", "Ignorados"]];

// Extratos de banco vêm em UTF-8 ou em Windows-1252: tenta UTF-8 estrito e cai para o segundo.
async function textoDoArquivo(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); }
}

export default function ConciliacaoExtrato({ store, contas = [], lancamentos = [], onAbrir }) {
  const { activeUnit } = store;
  const [contaSel, setContaSel] = useState(contas[0]?.id || "");
  const [periodo, setPeriodo] = useState(() => new Date().toISOString().slice(0, 7));
  const [filtro, setFiltro] = useState("todos");
  const [previa, setPrevia] = useState(null); // { arquivo, novos, duplicados, erros }
  const [escolha, setEscolha] = useState({}); // movId → lancamentoId escolhido quando há mais de um candidato
  const [aviso, setAviso] = useState("");
  const inputRef = useRef(null);

  const movimentos = store.extratoDe(activeUnit);
  const [ano, mes] = periodo.split("-").map(Number);
  const { itens, semMovimento } = analisarExtrato(movimentos, lancamentos, { contaId: contaSel, periodo });
  const resumo = resumoDoExtrato(itens.map((i) => i.mov));
  const seguros = itens.filter((i) => i.seguro);

  const lerArquivo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAviso("");
    const { movimentos: lidos, erros } = lerExtrato(await textoDoArquivo(file));
    const { novos, duplicados } = separarNovos(movimentos, lidos, contaSel);
    setPrevia({ arquivo: file.name, lidos: lidos.length, novos, duplicados, erros });
  };
  const confirmarImportacao = () => {
    if (!previa?.novos.length) { setPrevia(null); return; }
    store.importarExtrato(montarMovimentos(previa.novos, { unidadeId: activeUnit, contaId: contaSel }));
    const datas = previa.novos.map((m) => m.data).sort();
    setAviso(`${previa.novos.length} movimento(s) importado(s) (${dataBR(datas[0])} a ${dataBR(datas[datas.length - 1])}). Nada foi conciliado: confira abaixo.`);
    if (datas[0].slice(0, 7) !== periodo) setPeriodo(datas[datas.length - 1].slice(0, 7));
    setPrevia(null);
  };

  const conferir = (item, lancId) => {
    const l = lancamentos.find((x) => x.id === lancId);
    if (!l) return;
    if (store.conciliarMovimento(item.mov.id, lancId)) setAviso("");
  };
  const conferirSeguros = async () => {
    if (!await confirmar(`Conferir ${seguros.length} movimento(s) com par único e sinais fortes (mesmo valor, mesmo sentido, data próxima, sem concorrente)?\n\nIsso só marca o lançamento como conferido no extrato; não altera valor nem baixa nada. Dá para desfazer um a um.`)) return;
    seguros.forEach((i) => store.conciliarMovimento(i.mov.id, i.sugestao.lancamento.id));
  };
  const ignorar = (item) => {
    const motivo = window.prompt("Por que ignorar este movimento? (opcional: tarifa já lançada, estorno, etc.)", "");
    if (motivo === null) return;
    store.ignorarMovimento(item.mov.id, motivo.trim());
  };
  const desfazer = async (item) => {
    if (await confirmar("Desfazer a conciliação? O movimento volta a pendente e o lançamento deixa de constar como conferido.")) store.desfazerConciliacaoMovimento(item.mov.id);
  };

  const visiveis = itens.filter((i) => {
    if (filtro === "sugestao") return i.mov.estado === "pendente" && i.candidatos.length > 0;
    if (filtro === "sem") return i.mov.estado === "pendente" && i.candidatos.length === 0;
    if (filtro === "conciliado" || filtro === "ignorado") return i.mov.estado === filtro;
    return true;
  }).sort((a, b) => a.mov.data.localeCompare(b.mov.data) || String(a.mov.id).localeCompare(String(b.mov.id)));

  const col = "84px minmax(180px,1.2fr) 110px minmax(220px,1.6fr) 190px";
  const nomeLanc = (l) => `${l.descricao || l.categoria || "Lançamento"}${l.clienteNome ? ` · ${l.clienteNome}` : ""}`;

  if (contas.length === 0) return <Card><Empty icon={Landmark} title="Nenhuma conta cadastrada" sub="Cadastre uma conta em Financeiro → Bancos para importar o extrato." /></Card>;

  return (
    <>
      <div style={{ marginBottom: 14, fontSize: 12.5, color: C.text3, maxWidth: 760 }}>
        Importe o extrato do banco (OFX ou CSV) e confira cada movimento com o lançamento certo. O sistema só sugere; quem confirma é você. Movimento já importado não entra de novo.
      </div>

      <Card style={{ padding: 14, marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Banco / caixa">
            <select value={contaSel} onChange={(e) => setContaSel(e.target.value)} style={{ ...inp, width: "auto" }}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.banco || c.apelido || "Conta"}</option>)}
            </select>
          </Field>
          <Field label="Mês"><input type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} style={{ ...inp, width: "auto" }} /></Field>
          <input ref={inputRef} type="file" accept=".ofx,.csv,.txt" onChange={lerArquivo} style={{ display: "none" }} aria-label="Arquivo do extrato" />
          <Btn variant="soft" onClick={() => inputRef.current?.click()}><Upload size={15} /> Importar extrato (OFX ou CSV)</Btn>
        </div>
      </Card>

      {previa && (
        <Card style={{ padding: 14, marginBottom: 14, borderLeft: `4px solid ${C.teal}` }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>Prévia: {previa.arquivo}</div>
          <div style={{ fontSize: 13, color: C.text2 }}>
            {previa.lidos} movimento(s) lido(s) · <b>{previa.novos.length} novo(s)</b> · {previa.duplicados.length} já importado(s) (ignorados){previa.erros.length ? ` · ${previa.erros.length} linha(s) com problema` : ""}.
          </div>
          {previa.erros.length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12, color: C.amber }}>{previa.erros.slice(0, 5).map((t, i) => <li key={i}>{t}</li>)}{previa.erros.length > 5 && <li>… e mais {previa.erros.length - 5}</li>}</ul>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Btn onClick={confirmarImportacao} disabled={!previa.novos.length}>Importar {previa.novos.length} novo(s)</Btn>
            <Btn variant="ghost" onClick={() => setPrevia(null)}>Cancelar</Btn>
          </div>
        </Card>
      )}
      {aviso && <div role="status" style={{ background: C.tealPale, border: `1px solid ${C.teal}40`, borderRadius: 12, padding: "10px 14px", marginBottom: 14, fontSize: 12.5, color: C.text2 }}>{aviso}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 14 }}>
        {[["Pendentes", resumo.pendentes, C.amber], ["Conciliados", resumo.conciliados, C.green], ["Ignorados", resumo.ignorados, C.text3], ["Entradas no extrato", fmt(resumo.entradas), C.green], ["Saídas no extrato", fmt(resumo.saidas), C.red]].map(([t, v, cor]) => (
          <Card key={t}><div style={{ fontSize: 12.5, color: C.text3 }}>{t}</div><div style={{ fontFamily: serif, fontSize: 23, color: cor }}>{v}</div></Card>
        ))}
      </div>

      <Card style={{ padding: 0, overflow: "hidden", marginBottom: 14 }}>
        <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13.5 }}>Movimentos do extrato · {MESES[mes - 1]}/{ano} ({visiveis.length})</span>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", background: C.cream, borderRadius: 9, padding: 3, gap: 2, flexWrap: "wrap" }}>
              {FILTROS.map(([v, lb]) => (
                <button key={v} onClick={() => setFiltro(v)} className="cw-btn" style={{ padding: "5px 11px", borderRadius: 7, fontSize: 12, fontWeight: 600, border: "none", background: filtro === v ? C.white : "transparent", color: filtro === v ? C.cafe : C.text3 }}>{lb}</button>
              ))}
            </div>
            {seguros.length > 0 && <Btn variant="soft" style={{ padding: "6px 10px", fontSize: 12 }} onClick={conferirSeguros}><Check size={13} /> Conferir {seguros.length} segura(s)</Btn>}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}><div style={{ minWidth: 820 }}>
          <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
            <div>DATA</div><div>DESCRIÇÃO NO BANCO</div><div style={{ textAlign: "right" }}>VALOR</div><div>LANÇAMENTO</div><div>AÇÃO</div>
          </div>
          {visiveis.length === 0 && <div style={{ padding: 22, textAlign: "center", fontSize: 13, color: C.text4 }}>{movimentos.length === 0 ? "Nenhum extrato importado ainda. Use o botão acima." : "Nada neste mês e filtro."}</div>}
          {visiveis.map((i) => {
            const m = i.mov;
            const escolhido = escolha[m.id] || i.sugestao?.lancamento.id;
            const [rotulo, cor] = ESTADO[m.estado];
            const conciliadoCom = m.estado === "conciliado" ? lancamentos.find((l) => l.id === m.lancamentoId) : null;
            return (
              <div key={m.id} style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "10px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", fontSize: 13, background: m.estado === "conciliado" ? `${C.green}08` : undefined }}>
                <div style={{ color: C.text3 }}>{dataBR(m.data).slice(0, 5)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={m.descricao}>{m.descricao || "—"}</div>
                  <Badge color={cor}>{rotulo}</Badge>
                </div>
                <div style={{ textAlign: "right", fontWeight: 600, color: m.valor >= 0 ? C.green : C.red }}>{fmt(Math.abs(m.valor))}{m.valor < 0 ? " (saída)" : ""}</div>
                <div style={{ minWidth: 0, fontSize: 12.5 }}>
                  {m.estado === "conciliado" && <span style={{ cursor: onAbrir && conciliadoCom ? "pointer" : "default" }} onClick={() => conciliadoCom && onAbrir?.(conciliadoCom)}>{conciliadoCom ? nomeLanc(conciliadoCom) : "lançamento removido"}{m.conciliadoPor ? ` · por ${m.conciliadoPor}` : ""}</span>}
                  {m.estado === "ignorado" && <span style={{ color: C.text3 }}>{m.motivoIgnorado || "ignorado"}</span>}
                  {m.estado === "pendente" && i.candidatos.length === 0 && <span style={{ color: C.amber, display: "inline-flex", alignItems: "center", gap: 4 }}><AlertTriangle size={13} /> Pagamento sem lançamento: lance no Contas a Receber/Pagar</span>}
                  {m.estado === "pendente" && i.candidatos.length > 0 && (
                    <div>
                      {i.candidatos.length > 1 ? (
                        <select aria-label="Escolher lançamento" value={escolhido} onChange={(e) => setEscolha({ ...escolha, [m.id]: e.target.value })} style={{ ...inp, padding: "4px 8px", fontSize: 12, width: "100%" }}>
                          {i.candidatos.map((c) => <option key={c.lancamento.id} value={c.lancamento.id}>{nomeLanc(c.lancamento)} ({c.score})</option>)}
                        </select>
                      ) : <span>{nomeLanc(i.sugestao.lancamento)}</span>}
                      <div style={{ fontSize: 11, color: C.text4 }}>{(i.candidatos.find((c) => c.lancamento.id === escolhido) || i.sugestao).motivos.join(" · ")}{i.candidatos.length > 1 ? ` · ${i.candidatos.length} candidatos: escolha o certo` : ""}</div>
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {m.estado === "pendente" && i.candidatos.length > 0 && <Btn variant="soft" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => conferir(i, escolhido)}><Check size={13} /> Conferir</Btn>}
                  {m.estado === "pendente" && <Btn variant="ghost" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => ignorar(i)}><EyeOff size={13} /> Ignorar</Btn>}
                  {m.estado === "conciliado" && <Btn variant="ghost" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => desfazer(i)}><Undo2 size={13} /> Desfazer</Btn>}
                  {m.estado === "ignorado" && <Btn variant="ghost" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => store.reabrirMovimento(m.id)}>Reabrir</Btn>}
                </div>
              </div>
            );
          })}
        </div></div>
      </Card>

      {semMovimento.length > 0 && (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}` }}>
            <div style={{ fontWeight: 700, fontSize: 13.5 }}>Lançamentos pagos sem movimento no extrato ({semMovimento.length})</div>
            <div style={{ fontSize: 12, color: C.text3 }}>Pagos neste mês e conta, ainda sem par no extrato importado. Importe o extrato do período ou confira se o pagamento caiu em outra conta.</div>
          </div>
          <div style={{ padding: "6px 18px", maxHeight: 260, overflowY: "auto" }}>
            {semMovimento.map((l) => (
              <div key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: `1px solid ${C.border2}`, fontSize: 12.5, cursor: onAbrir ? "pointer" : "default" }} onClick={() => onAbrir?.(l)}>
                <span style={{ color: C.text2, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomeLanc(l)}</span>
                <span style={{ fontWeight: 600, color: l.tipo === "entrada" ? C.green : C.red, whiteSpace: "nowrap" }}>{fmt(l.valor)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
