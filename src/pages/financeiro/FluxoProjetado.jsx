import { useState } from "react";
import { avisar } from "../../lib/dialogos.js";
import { AlertTriangle, Download, TrendingUp, Wallet } from "lucide-react";
import { Card, Badge, Btn, Field, Empty } from "../../components/ui.jsx";
import { C, serif, fmt, inp } from "../../lib/theme.js";
import { hojeSP } from "../../lib/financeiro.js";
import { projetarFluxo } from "../../lib/fluxoProjetado.js";

// Fluxo de Caixa → Projetado: como o saldo fica se o que está previsto acontecer.

const p2 = (n) => String(n).padStart(2, "0");
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function FluxoProjetado({ contas, lancamentos, nomes, saldoDaConta, onAbrir }) {
  const h = hojeSP();
  const hojeISO = `${h.ano}-${p2(h.mes + 1)}-${p2(h.dia)}`;
  const fimPadrao = (() => { const d = new Date(h.ano, h.mes + 3, 0); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; })();
  const [de, setDe] = useState(hojeISO);
  const [ate, setAte] = useState(fimPadrao);
  const [contaSel, setContaSel] = useState("todos");
  const [categoria, setCategoria] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");

  if (!contas.length) return <Card><Empty icon={Wallet} title="Nenhuma conta" sub="Cadastre uma conta em Bancos." /></Card>;

  const todos = contaSel === "todos";
  const escopo = todos ? contas : contas.filter((c) => c.id === contaSel);
  const saldoBase = escopo.reduce((s, c) => s + saldoDaConta(c, lancamentos), 0);
  const r = projetarFluxo(lancamentos, { de, ate, saldoBase, idsContas: todos ? null : new Set([contaSel]), hoje: h });

  const nomePessoa = (l) => nomes[l.tipo === "saida" ? l.fornecedorId : l.clienteId] || l.clienteNome || "";
  const termo = semAcento(pessoa).trim();
  const visiveis = r.linhas.filter(({ l }) =>
    (!categoria || l.categoria === categoria)
    && (!termo || semAcento(`${nomePessoa(l)} ${l.descricao || ""}`).includes(termo))
    && (min === "" || l.valor >= Number(min))
    && (max === "" || l.valor <= Number(max)));
  const filtrado = visiveis.length !== r.linhas.length || !!(categoria || termo || min || max);
  const soma = (tipo) => visiveis.reduce((s, { l }) => s + (l.tipo === tipo ? l.valor : 0), 0);
  const entradas = soma("entrada"), saidas = soma("saida");
  const categorias = [...new Set(r.linhas.map(({ l }) => l.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const primeiroNegativo = r.linhas.find((x) => x.saldo < 0);

  const exportar = async () => {
    try {
      const XLSX = await import("xlsx");
      const aoa = [
        ["Vencimento", "Descrição", "Cliente ou fornecedor", "Categoria", "Entrada", "Saída", ...(filtrado ? [] : ["Saldo projetado"])],
        ...visiveis.map((x) => [x.vencimento, x.l.descricao || "", nomePessoa(x.l), x.l.categoria || "", x.l.tipo === "entrada" ? x.l.valor : "", x.l.tipo === "saida" ? x.l.valor : "", ...(filtrado ? [] : [x.saldo])]),
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Fluxo projetado");
      XLSX.writeFile(wb, `fluxo-projetado-${de}-a-${ate}.xlsx`);
    } catch {
      avisar.erro("Não foi possível gerar o Excel. Tente de novo.");
    }
  };

  const cartoes = [
    { rotulo: de > hojeISO ? "Saldo previsto no início" : "Saldo de hoje", valor: r.saldoAbertura, cor: C.text },
    { rotulo: filtrado ? "Entradas filtradas" : "Entradas previstas", valor: entradas, cor: C.green },
    { rotulo: filtrado ? "Saídas filtradas" : "Saídas previstas", valor: saidas, cor: C.red },
    { rotulo: "Saldo previsto no fim", valor: r.saldoFim, cor: r.saldoFim >= 0 ? C.teal : C.red },
  ];
  const th = { textAlign: "left", padding: "10px 12px", fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.6, whiteSpace: "nowrap" };
  const td = { padding: "10px 12px", fontSize: 12.5, borderTop: `1px solid ${C.border2}`, verticalAlign: "top" };
  const dir = { textAlign: "right", whiteSpace: "nowrap" };
  const auto = { ...inp, width: "auto" };

  return (
    <>
      <Card style={{ padding: 14, marginBottom: 14, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Field label="De"><input type="date" value={de} min={hojeISO} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} style={auto} /></Field>
        <Field label="Até"><input type="date" value={ate} min={de} onChange={(e) => e.target.value && setAte(e.target.value)} style={auto} /></Field>
        <Field label="Banco / caixa">
          <select value={contaSel} onChange={(e) => setContaSel(e.target.value)} style={auto}>
            <option value="todos">Todos</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}{c.apelido ? ` · ${c.apelido}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Categoria">
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} style={auto}>
            <option value="">Todas</option>
            {categorias.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Cliente ou fornecedor" style={{ flex: 1, minWidth: 190 }}>
          <input value={pessoa} onChange={(e) => setPessoa(e.target.value)} placeholder="Nome ou descrição" style={{ ...inp, width: "100%" }} />
        </Field>
        <Field label="Valor de"><input type="number" min="0" value={min} onChange={(e) => setMin(e.target.value)} style={{ ...inp, width: 110 }} /></Field>
        <Field label="Valor até"><input type="number" min="0" value={max} onChange={(e) => setMax(e.target.value)} style={{ ...inp, width: 110 }} /></Field>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 14 }}>
        {cartoes.map((c) => (
          <Card key={c.rotulo}>
            <div style={{ fontSize: 12, color: C.text3 }}>{c.rotulo}</div>
            <div style={{ fontFamily: serif, fontSize: 22, color: c.cor }}>{fmt(c.valor)}</div>
          </Card>
        ))}
      </div>

      {primeiroNegativo && (
        <Card style={{ marginBottom: 14, borderLeft: `4px solid ${C.red}`, display: "flex", gap: 10, alignItems: "center" }}>
          <AlertTriangle size={17} color={C.red} style={{ flexShrink: 0 }} />
          <div style={{ fontSize: 12.5 }}>Com o que está previsto, o saldo fica negativo em <b>{primeiroNegativo.vencimento}</b> ({fmt(primeiroNegativo.saldo)}).</div>
        </Card>
      )}
      {(r.emAtraso.qtd > 0 || r.semData > 0) && (
        <div style={{ fontSize: 12, color: C.text3, marginBottom: 14, lineHeight: 1.5 }}>
          {r.emAtraso.qtd > 0 && <>Fora da projeção por já ter vencido sem baixa: <b>{fmt(r.emAtraso.entradas)}</b> a receber e <b>{fmt(r.emAtraso.saidas)}</b> a pagar ({r.emAtraso.qtd} título{r.emAtraso.qtd === 1 ? "" : "s"}). </>}
          {r.semData > 0 && <>{r.semData} título{r.semData === 1 ? "" : "s"} sem vencimento também não entra{r.semData === 1 ? "" : "m"}.</>}
        </div>
      )}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: C.text3 }}>{visiveis.length} previsto{visiveis.length === 1 ? "" : "s"}{filtrado ? ". O saldo de cada linha considera todos os previstos, não só os filtrados." : ""}</span>
          <Btn variant="soft" disabled={!visiveis.length} onClick={exportar}><Download size={15} /> Exportar Excel</Btn>
        </div>
        {visiveis.length === 0 ? (
          <Empty icon={TrendingUp} title="Nada previsto aqui" sub="Ajuste o período ou os filtros." />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 780, borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={th}>VENCE</th><th style={{ ...th, ...dir }}>ENTRADA</th><th style={{ ...th, ...dir }}>SAÍDA</th><th style={{ ...th, ...dir }}>SALDO PREVISTO</th><th style={th}>DESCRIÇÃO</th><th style={th}>SITUAÇÃO</th>
              </tr></thead>
              <tbody>
                {visiveis.map((x) => (
                  <tr key={x.l.id} className="cw-row" onClick={() => onAbrir && onAbrir(x.l)} style={{ cursor: "pointer" }}>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{x.vencimento}</td>
                    <td style={{ ...td, ...dir, color: C.green, fontWeight: 600 }}>{x.l.tipo === "entrada" ? `+ ${fmt(x.l.valor)}` : ""}</td>
                    <td style={{ ...td, ...dir, color: C.red, fontWeight: 600 }}>{x.l.tipo === "saida" ? `- ${fmt(x.l.valor)}` : ""}</td>
                    <td style={{ ...td, ...dir, fontWeight: 600, color: x.saldo < 0 ? C.red : C.text }}>{fmt(x.saldo)}</td>
                    <td style={{ ...td, minWidth: 210 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{x.l.descricao || x.l.categoria}</div>
                      <div style={{ fontSize: 11, color: C.text4 }}>{[x.l.categoria, nomePessoa(x.l)].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td style={td}><Badge color={C.amber} bg={C.amberPale}>Previsto</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
