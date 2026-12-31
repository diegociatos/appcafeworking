import { Card, Badge } from "./ui.jsx";
import { C, serif, fmt } from "../lib/theme.js";
import { useStore } from "../lib/store.jsx";
import { podeLerEntidade } from "../lib/permissoes.js";
import { fichaDoCliente } from "../lib/ficha360.js";
import GrupoEmpresarialCliente from "./GrupoEmpresarialCliente.jsx";

const COR_NIVEL = { alta: C.red, media: C.amber, baixa: C.blue };
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const STATUS_LANC = { previsto: "A receber", pago: "Pago" };
const dataHora = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }); };
const compTxt = (comp) => (comp == null ? "" : `${MESES[((comp % 12) + 12) % 12]}/${Math.floor(comp / 12)}`);

const Bloco = ({ titulo, children, vazio }) => (
  <div style={{ border: `1px solid ${C.border2}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.4, color: C.text3, marginBottom: 8 }}>{titulo}</div>
    {vazio ? <div style={{ fontSize: 12.5, color: C.text4 }}>{vazio}</div> : children}
  </div>
);
const Linha = ({ esq, dir }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "4px 0", fontSize: 12.5 }}>
    <span style={{ color: C.text2, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{esq}</span>
    <span style={{ fontWeight: 600, color: C.text, whiteSpace: "nowrap" }}>{dir}</span>
  </div>
);

// Ficha 360: tudo do cliente em um lugar, de leitura. Cada bloco respeita o que o perfil pode ler.
export default function Ficha360Cliente({ cli }) {
  const store = useStore();
  const { perfil } = store;
  const unidade = cli.unidadeId;
  const veContratos = podeLerEntidade(perfil, "contratos");
  const veFinanceiro = podeLerEntidade(perfil, "lancamentos");
  const f = fichaDoCliente(cli, {
    contratos: veContratos ? store.contratosDe(unidade) : [],
    lancamentos: veFinanceiro ? store.lancamentosDe(unidade) : [],
    boletos: veFinanceiro ? store.boletosDe(unidade) : [],
    notas: veFinanceiro ? store.notasFiscaisDe(unidade) : [],
    reservas: (store.reservas || []).filter((r) => r.unidadeId === unidade),
    compFimContrato: store.compFimContrato,
  });
  // Alerta só aparece se o perfil enxerga o dado que o gerou.
  const alertas = f.alertas.filter((a) => (["inadimplencia", "sem_faturamento"].includes(a.tipo) ? veFinanceiro : ["contrato_vencido", "contrato_vencendo", "sem_contrato"].includes(a.tipo) ? veContratos : true));

  return (
    <Card style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Visão Completa do Cliente</div>
        <span style={{ fontSize: 12, color: C.text3 }}>Contratos, financeiro, cobranças, notas e reservas</span>
      </div>

      {alertas.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {alertas.map((a, i) => <Badge key={i} color={COR_NIVEL[a.nivel]}>{a.texto}</Badge>)}
        </div>
      )}

      <GrupoEmpresarialCliente cli={cli} veFinanceiro={veFinanceiro} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12 }}>
        {veContratos && (
          <Bloco titulo="CONTRATOS" vazio={f.contratos.length ? null : "Nenhum contrato cadastrado para este cliente."}>
            {f.contratos.map((c) => (
              <Linha key={c.id} esq={`${c.plano || "Contrato"} · ${c.status}${c.fim != null ? ` · até ${compTxt(c.fim)}` : ""}`} dir={c.valorMensal ? `${fmt(c.valorMensal)}/mês` : "—"} />
            ))}
          </Bloco>
        )}

        {veFinanceiro && (
          <Bloco titulo="FINANCEIRO" vazio={f.financeiro.ultimos.length ? null : "Sem lançamentos de receita para este cliente."}>
            <Linha esq="Em aberto (vencido + a vencer)" dir={fmt(f.financeiro.aberto)} />
            <Linha esq={`Vencido${f.financeiro.titulosVencidos ? ` (${f.financeiro.titulosVencidos} título(s))` : ""}`} dir={<span style={{ color: f.financeiro.vencido ? C.red : C.text }}>{fmt(f.financeiro.vencido)}</span>} />
            <Linha esq="Pago neste ano" dir={fmt(f.financeiro.pagoAno)} />
            <div style={{ borderTop: `1px solid ${C.border2}`, marginTop: 6, paddingTop: 6 }}>
              {f.financeiro.ultimos.map((l) => <Linha key={l.id} esq={`${MESES[l.mes] || ""}/${l.ano} · ${l.descricao}`} dir={`${fmt(l.valor)} · ${STATUS_LANC[l.status] || l.status}`} />)}
            </div>
          </Bloco>
        )}

        {veFinanceiro && (
          <Bloco titulo="BOLETOS" vazio={f.boletos.length ? null : "Nenhum boleto emitido."}>
            {f.boletos.map((b) => <Linha key={b.id} esq={`Venc. ${b.venc || "—"} · ${b.status || ""}`} dir={fmt(b.valor)} />)}
          </Bloco>
        )}

        {veFinanceiro && (
          <Bloco titulo="NOTAS FISCAIS" vazio={f.notas.length ? null : "Nenhuma nota emitida."}>
            {f.notas.map((n) => <Linha key={n.id} esq={`${n.numero ? `Nº ${n.numero} · ` : ""}${n.status || ""}`} dir={fmt(n.valor)} />)}
          </Bloco>
        )}

        <Bloco titulo="RESERVAS" vazio={f.reservas.total ? null : "Nenhuma reserva."}>
          <Linha esq="Total de reservas" dir={f.reservas.total} />
          {f.reservas.proximas.map((r) => <Linha key={r.id} esq={r.titulo || r.salaNome || r.sala || "Reserva"} dir={dataHora(r.startAt || r.start_at)} />)}
          {f.reservas.proximas.length === 0 && f.reservas.total > 0 && <div style={{ fontSize: 12, color: C.text4 }}>Nenhuma reserva futura.</div>}
        </Bloco>
      </div>
    </Card>
  );
}
