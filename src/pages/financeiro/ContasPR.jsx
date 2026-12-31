import { useState } from "react";
import { confirmar, avisar } from "../../lib/dialogos.js";
import { ArrowDownRight, ArrowUpRight, Barcode, Check, Download, Edit3, Paperclip, Plus, Printer, Receipt, Search, Trash2 } from "lucide-react";
import { Card, Badge, Btn, Field, Empty, Modal } from "../../components/ui.jsx";
import { C, serif, fmt, inp } from "../../lib/theme.js";
import { linhasDeContas, resumoContas, dataBRdeISO } from "../../lib/contasPR.js";
import { hojeSP, vencimentoReal } from "../../lib/financeiro.js";
import { calcularEncargos, lancamentoDeEncargos } from "../../lib/encargos.js";
import { escapeHtml } from "../../lib/espelhoNota.js";
import { Th, Paginacao } from "../../components/TabelaUx.jsx";
import { usePersistente } from "../../lib/usePersistente.js";
import { ordenar, paginar } from "../../lib/tabela.js";

// Contas a Pagar e a Receber: títulos em aberto, com filtro, seleção e baixa.

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SITUACAO = {
  vencida: { rotulo: "Vencida", cor: C.red },
  hoje: { rotulo: "Vence hoje", cor: C.amber },
  a_vencer: { rotulo: "A vencer", cor: C.teal },
  sem_data: { rotulo: "Sem vencimento", cor: C.text3 },
};
const sel = { ...inp, width: "auto" };
const ORDEM_SITUACAO = { vencida: 0, hoje: 1, a_vencer: 2, sem_data: 3 };
const COLUNAS = {
  vence: { valor: (x) => (Number.isFinite(x.chave) ? x.chave : null), tipo: "numero" },
  descricao: { valor: (x) => x.l.descricao || x.l.categoria },
  pessoa: { valor: (x) => x.pessoa },
  situacao: { valor: (x) => ORDEM_SITUACAO[x.situacao], tipo: "numero" },
  valor: { valor: (x) => x.l.valor, tipo: "numero" },
};

export default function ContasPR({ lancamentos, tipo, contas, nomes, unidadeNome, saldoPrevisto, onNova, onAbrir, onBaixar, onEditar, onExcluir }) {
  const hoje = hojeSP();
  const ehReceber = tipo === "entrada";
  const cor = ehReceber ? C.green : C.red;
  // Filtros, ordem e tamanho da página ficam guardados ao navegar entre telas (um conjunto por tipo).
  const [filtros, setFiltros] = usePersistente(`contasPR:${tipo}:filtros`, { busca: "", situacao: "todas", periodo: "todas", base: "vencimento" }); // periodo: "todas" | "AAAA-MM"
  const [ordem, setOrdem] = usePersistente(`contasPR:${tipo}:ordem`, null);
  const [tamanho, setTamanho] = usePersistente("contasPR:tamanho", 25);
  const [pagina, setPagina] = useState(1);
  const { busca, situacao, periodo, base } = filtros;
  const muda = (campo) => (v) => { setFiltros((f) => ({ ...f, [campo]: v })); setPagina(1); };
  const setBusca = muda("busca"), setSituacao = muda("situacao"), setPeriodo = muda("periodo"), setBase = muda("base");
  const [marcados, setMarcados] = useState(() => new Set());
  const [baixando, setBaixando] = useState(null);

  const [anoP, mesP] = periodo === "todas" ? [null, null] : periodo.split("-").map(Number);
  const recorte = { tipo, busca, nomes, base, ...(anoP ? { ano: anoP, mes: mesP - 1 } : {}) };
  const doPeriodo = linhasDeContas(lancamentos, recorte, hoje);
  const filtradas = situacao === "todas" ? doPeriodo : doPeriodo.filter((x) => x.situacao === situacao);
  const linhas = ordem ? ordenar(filtradas, ordem.coluna, ordem.direcao, COLUNAS) : filtradas;
  const pag = paginar(linhas, pagina, tamanho);
  const resumo = resumoContas(doPeriodo);
  const selecionadas = linhas.filter((x) => marcados.has(x.l.id));
  const somaSel = selecionadas.reduce((s, x) => s + x.l.valor, 0);

  const alternar = (id) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todasMarcadas = linhas.length > 0 && selecionadas.length === linhas.length;
  const alvo = selecionadas.length ? selecionadas : linhas;
  const esteMes = `${hoje.ano}-${String(hoje.mes + 1).padStart(2, "0")}`;
  const rotuloPeriodo = anoP ? `${MESES[mesP - 1]} de ${anoP}, por ${base === "competencia" ? "competência" : "vencimento"}` : "Todos os períodos";
  const titulo = ehReceber ? "Contas a Receber" : "Contas a Pagar";
  const pessoaRotulo = ehReceber ? "Cliente" : "Fornecedor";

  const excluir = async (l) => {
    if (await confirmar(`Enviar "${l.descricao || l.categoria || "esta conta"}" (${fmt(l.valor)}) para a lixeira?\n\nEla sai das telas, mas pode ser restaurada em Cadastros → Lixeira.`)) onExcluir(l);
  };

  const exportar = async () => {
    try {
      const XLSX = await import("xlsx");
      const aoa = [
        ["Vencimento", "Situação", "Descrição", pessoaRotulo, "Categoria", "Subcategoria", "Valor"],
        ...alvo.map((x) => [x.vencimento, SITUACAO[x.situacao].rotulo, x.l.descricao || "", x.pessoa, x.l.categoria || "", x.l.subcategoria || "", x.l.valor]),
        [], ["", "", "", "", "", "Total", alvo.reduce((s, x) => s + x.l.valor, 0)],
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), titulo);
      XLSX.writeFile(wb, `${ehReceber ? "contas-a-receber" : "contas-a-pagar"}-${periodo === "todas" ? "todas" : periodo}.xlsx`);
    } catch {
      avisar.erro("Não foi possível gerar o Excel. Tente de novo.");
    }
  };

  const imprimir = () => {
    const w = window.open("", "_blank");
    if (!w) { avisar.erro("O navegador bloqueou a janela de impressão. Libere os pop-ups deste site e tente de novo."); return; }
    const e = escapeHtml;
    const corpo = alvo.map((x) => `<tr><td>${e(x.vencimento || "sem data")}</td><td>${e(x.l.descricao || "")}</td><td>${e(x.pessoa)}</td><td>${e(x.l.categoria || "")}</td><td class="v">${e(fmt(x.l.valor))}</td><td class="c"></td></tr>`).join("");
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e(titulo)}</title><style>
      body{font:12px system-ui,sans-serif;color:#222;margin:28px}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 16px;color:#666}
      table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}th{font-size:10px;text-transform:uppercase;color:#666}
      .v{text-align:right;white-space:nowrap}.c{width:26px;border:1px solid #bbb}tfoot td{font-weight:700;border-bottom:0}
      .ass{margin-top:52px;width:280px;border-top:1px solid #444;padding-top:6px;color:#666}
      </style></head><body><h1>${e(titulo)}${unidadeNome ? ` · ${e(unidadeNome)}` : ""}</h1><p>${e(rotuloPeriodo)} · ${alvo.length} título(s)</p>
      <table><thead><tr><th>Vencimento</th><th>Descrição</th><th>${e(pessoaRotulo)}</th><th>Categoria</th><th class="v">Valor</th><th></th></tr></thead>
      <tbody>${corpo}</tbody><tfoot><tr><td colspan="4">Total</td><td class="v">${e(fmt(alvo.reduce((s, x) => s + x.l.valor, 0)))}</td><td></td></tr></tfoot></table>
      <div class="ass">Conferido por</div></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const cartoes = [
    { id: "todas", rotulo: ehReceber ? "Total a receber" : "Total a pagar", valor: resumo.total, sub: `${resumo.qtd} título${resumo.qtd === 1 ? "" : "s"}`, cor },
    { id: "vencida", rotulo: ehReceber ? "Em atraso" : "Vencidas", valor: resumo.vencido, sub: `${resumo.qtdVencido} título${resumo.qtdVencido === 1 ? "" : "s"}`, cor: C.red },
    { id: "hoje", rotulo: "Vencem hoje", valor: resumo.hoje, sub: `${resumo.qtdHoje} título${resumo.qtdHoje === 1 ? "" : "s"}`, cor: C.amber },
    { id: "a_vencer", rotulo: "A vencer", valor: resumo.aVencer, cor: C.teal },
  ];
  const th = { textAlign: "left", padding: "10px 12px", fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.6, whiteSpace: "nowrap" };
  const td = { padding: "10px 12px", fontSize: 12.5, borderTop: `1px solid ${C.border2}`, verticalAlign: "top" };

  return (
    <>
      <Card style={{ padding: 12, marginBottom: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Btn variant={periodo === "todas" ? "soft" : "ghost"} onClick={() => setPeriodo("todas")}>Todas</Btn>
        <Btn variant={periodo === esteMes ? "soft" : "ghost"} onClick={() => setPeriodo(esteMes)}>Este Mês</Btn>
        <input type="month" aria-label="Escolher o mês" value={periodo === "todas" ? "" : periodo} onChange={(e) => setPeriodo(e.target.value || "todas")} style={sel} />
        <select aria-label="Contar o mês por" value={base} onChange={(e) => setBase(e.target.value)} style={sel}>
          <option value="vencimento">Por vencimento</option>
          <option value="competencia">Por competência</option>
        </select>
        <div style={{ position: "relative", flex: "1 1 200px" }}>
          <Search size={15} color={C.text3} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }} />
          <input aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar por descrição, ${pessoaRotulo.toLowerCase()}, categoria ou valor`} style={{ ...inp, width: "100%", paddingLeft: 34 }} />
        </div>
        <Btn onClick={() => onNova(tipo)} style={{ background: cor }}><Plus size={16} /> Nova Conta</Btn>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 14 }}>
        {cartoes.map((c) => (
          <button key={c.id} type="button" className="cw-card cw-lift" aria-pressed={situacao === c.id}
            onClick={() => setSituacao(situacao === c.id ? "todas" : c.id)}
            style={{ textAlign: "left", background: "#fff", borderRadius: 14, padding: "13px 15px", border: `1px solid ${C.border2}`, borderLeft: `4px solid ${c.cor}`, outline: situacao === c.id && c.id !== "todas" ? `2px solid ${c.cor}` : "none" }}>
            <div style={{ fontSize: 12, color: C.text3 }}>{c.rotulo}</div>
            <div style={{ fontFamily: serif, fontSize: 21, color: c.cor }}>{fmt(c.valor)}</div>
            {c.sub && <div style={{ fontSize: 11, color: C.text4 }}>{c.sub}</div>}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, color: C.text3, marginBottom: 12 }}>
        Saldo previsto (a receber − a pagar): <b style={{ color: saldoPrevisto >= 0 ? C.green : C.red }}>{fmt(saldoPrevisto)}</b>. Contas previstas entram no DRE por competência e saem do caixa só ao dar baixa.
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <span style={{ fontSize: 12.5, color: C.text3, flex: 1, minWidth: 200 }}>
          {selecionadas.length
            ? <><b style={{ color: C.text }}>{selecionadas.length} selecionada{selecionadas.length === 1 ? "" : "s"}</b> · soma <b style={{ color: cor }}>{fmt(somaSel)}</b></>
            : <>{linhas.length} título{linhas.length === 1 ? "" : "s"} na lista. Marque linhas para somar, exportar ou imprimir só elas.</>}
        </span>
        <Btn variant="soft" disabled={!alvo.length} onClick={exportar}><Download size={15} /> Exportar Excel</Btn>
        <Btn variant="soft" disabled={!alvo.length} onClick={imprimir}><Printer size={15} /> Imprimir ou PDF</Btn>
      </div>

      {linhas.length === 0 ? (
        <Card><Empty icon={Receipt} title={lancamentos.some((l) => l.tipo === tipo && l.status === "previsto") ? "Nada com esses filtros" : "Nada pendente"} sub={lancamentos.some((l) => l.tipo === tipo && l.status === "previsto") ? "Ajuste o período, a situação ou a busca." : `Sem contas a ${ehReceber ? "receber" : "pagar"}.`} /></Card>
      ) : (
        <Card style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 860, borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...th, width: 34 }}><input type="checkbox" aria-label="Selecionar todas" checked={todasMarcadas} onChange={() => setMarcados(todasMarcadas ? new Set() : new Set(linhas.map((x) => x.l.id)))} /></th>
                <Th id="vence" ordem={ordem} onOrdem={setOrdem}>VENCE</Th>
                <Th id="descricao" ordem={ordem} onOrdem={setOrdem}>DESCRIÇÃO</Th>
                <Th id="pessoa" ordem={ordem} onOrdem={setOrdem}>{pessoaRotulo.toUpperCase()}</Th>
                <Th id="situacao" ordem={ordem} onOrdem={setOrdem}>SITUAÇÃO</Th>
                <Th id="valor" ordem={ordem} onOrdem={setOrdem} align="right">VALOR</Th>
                <Th align="right">AÇÕES</Th>
              </tr>
            </thead>
            <tbody>
              {pag.itens.map((x) => {
                const s = SITUACAO[x.situacao], l = x.l;
                return (
                  <tr key={l.id} className="cw-row" onClick={() => onAbrir(l)} style={{ cursor: "pointer" }}>
                    <td style={td} onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Selecionar ${l.descricao || "conta"}`} checked={marcados.has(l.id)} onChange={() => alternar(l.id)} /></td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{x.vencimento || "—"}</td>
                    <td style={{ ...td, minWidth: 200 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{l.descricao || l.categoria}</span>
                        {l.grupoRecorrencia && <Badge color={C.teal}>Recorrente</Badge>}
                        {l.boletoId && <span title="Boleto emitido" style={{ display: "inline-flex" }}><Barcode size={13} color={C.cafe} /></span>}
                        {l.anexo && <Paperclip size={12} color={C.text4} />}
                      </div>
                      <div style={{ fontSize: 11, color: C.text3 }}>{l.categoria}{l.subcategoria ? ` › ${l.subcategoria}` : ""}</div>
                    </td>
                    <td style={td}>{x.pessoa || <span style={{ color: C.text4 }}>—</span>}</td>
                    <td style={td}><Badge color={s.cor}>{s.rotulo}</Badge></td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap", fontFamily: serif, fontSize: 15, color: cor }}>{fmt(l.valor)}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => setBaixando(l)} title="Dar baixa" aria-label={`Dar baixa em ${l.descricao || "conta"}`} className="cw-btn" style={{ color: C.green, padding: 6 }}><Check size={16} /></button>
                      <button type="button" onClick={() => onEditar(l)} title="Editar" aria-label={`Editar ${l.descricao || "conta"}`} className="cw-btn" style={{ color: C.text3, padding: 6 }}><Edit3 size={15} /></button>
                      <button type="button" onClick={() => excluir(l)} title="Excluir" aria-label={`Excluir ${l.descricao || "conta"}`} className="cw-btn" style={{ color: C.red, padding: 6 }}><Trash2 size={15} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Paginacao p={pag} onPagina={setPagina} tamanho={tamanho} onTamanho={(n) => { setTamanho(n); setPagina(1); }} rotulo="títulos" />
        </Card>
      )}

      {baixando && (
        <BaixaModal lanc={baixando} contas={contas} onClose={() => setBaixando(null)}
          onConfirmar={(dados, extra) => { onBaixar(baixando, dados, extra); setBaixando(null); }} />
      )}
    </>
  );
}

/** Pergunta em que dia e de qual conta o dinheiro saiu (ou entrou). */
export function BaixaModal({ lanc, contas, onClose, onConfirmar }) {
  const h = hojeSP();
  const hojeISO = `${h.ano}-${String(h.mes + 1).padStart(2, "0")}-${String(h.dia).padStart(2, "0")}`;
  const [data, setData] = useState(hojeISO);
  const [contaId, setContaId] = useState(contas.some((c) => c.id === lanc.contaId) ? lanc.contaId : contas[0]?.id || "");
  const ehReceber = lanc.tipo === "entrada";
  const Icone = ehReceber ? ArrowUpRight : ArrowDownRight;
  const [comEncargos, setComEncargos] = useState(false);
  const [multa, setMulta] = useState(null); // null = valor calculado
  const [juros, setJuros] = useState(null);
  const venc = vencimentoReal(lanc);
  const [a, m, d] = String(data || hojeISO).split("-").map(Number);
  const calc = calcularEncargos({ valor: lanc.valor, venc, hoje: { ano: a, mes: m - 1, dia: d } });
  const podeCobrar = ehReceber && calc.dias > 0;
  const enc = { multa: multa ?? calc.multa, juros: juros ?? calc.juros };
  const confirmar = (e) => {
    e.preventDefault();
    if (!data) return;
    const dados = { dataPagamento: dataBRdeISO(data), contaId: contaId || undefined };
    onConfirmar(dados, podeCobrar && comEncargos ? lancamentoDeEncargos(lanc, enc, dados) : null);
  };
  return (
    <Modal title={ehReceber ? "Confirmar Recebimento" : "Confirmar Pagamento"} onClose={onClose} maxWidth={440}>
      <form onSubmit={confirmar}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", background: C.cream, borderRadius: 12, padding: 12, marginBottom: 16 }}>
          <Icone size={20} color={ehReceber ? C.green : C.red} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{lanc.descricao || lanc.categoria}</div>
            <div style={{ fontSize: 11.5, color: C.text3 }}>{lanc.dataVencimento ? `Vencimento ${lanc.dataVencimento}` : lanc.categoria}</div>
          </div>
          <div style={{ fontFamily: serif, fontSize: 17 }}>{fmt(lanc.valor)}</div>
        </div>
        <Field label={ehReceber ? "Recebido em" : "Pago em"}>
          <input type="date" value={data} max={hojeISO} onChange={(e) => setData(e.target.value)} style={inp} required />
          <div style={{ fontSize: 11, color: C.text4, marginTop: 5 }}>É esta data que coloca o valor no mês certo do Fluxo de Caixa.</div>
        </Field>
        {contas.length > 0 && (
          <Field label={ehReceber ? "Entrou em qual conta" : "Saiu de qual conta"}>
            <select value={contaId} onChange={(e) => setContaId(e.target.value)} style={inp}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}{c.apelido ? ` · ${c.apelido}` : ""}</option>)}
            </select>
          </Field>
        )}
        {podeCobrar && (
          <div style={{ border: `1px solid ${C.border2}`, borderRadius: 12, padding: 12, marginBottom: 14 }}>
            <label style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13, cursor: "pointer" }}>
              <input type="checkbox" checked={comEncargos} onChange={(e) => setComEncargos(e.target.checked)} style={{ marginTop: 2 }} />
              <span>O cliente pagou com multa e juros
                <span style={{ display: "block", fontSize: 11.5, color: C.text3 }}>Multa de 2% e juros de 1% ao mês, {calc.dias} dia{calc.dias === 1 ? "" : "s"} de juros até a data escolhida. Vencimento em fim de semana conta a partir de segunda.</span>
              </span>
            </label>
            {comEncargos && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
                  <label style={{ fontSize: 11.5, color: C.text3 }}>Multa (R$)
                    <input type="number" min="0" step="0.01" value={enc.multa} onChange={(e) => setMulta(Math.max(0, +e.target.value))} style={{ ...inp, marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 11.5, color: C.text3 }}>Juros (R$)
                    <input type="number" min="0" step="0.01" value={enc.juros} onChange={(e) => setJuros(Math.max(0, +e.target.value))} style={{ ...inp, marginTop: 4 }} />
                  </label>
                </div>
                <div style={{ fontSize: 12.5, marginTop: 10 }}>Total recebido: <b>{fmt(lanc.valor + enc.multa + enc.juros)}</b></div>
                <div style={{ fontSize: 11, color: C.text4, marginTop: 3 }}>O título é baixado pelo valor original e a multa com os juros entram como uma receita separada.</div>
              </>
            )}
          </div>
        )}
        <Btn type="submit" style={{ width: "100%", justifyContent: "center" }}><Check size={16} /> Dar Baixa</Btn>
      </form>
    </Modal>
  );
}
