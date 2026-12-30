import {
  DollarSign, Users, Coffee, TrendingUp, CheckCircle2,
  MapPin, ArrowUpRight, Building2, AlertCircle, Mail, DoorOpen, Target,
  Receipt,
} from "lucide-react";
import { Card, Badge, Btn, PageHead } from "../components/ui.jsx";
import { C, serif, fmt, fmtShort } from "../lib/theme.js";
import { useStore } from "../lib/store.jsx";
import { getCurrentCompetencia, MESES_BR as MESES } from "../lib/dateUtils.js";
import { resumoRecebiveis, hojeSP } from "../lib/financeiro.js";
import { movimentoDoPeriodo, inadimplencia, resumoDaUnidade } from "../lib/indicadores.js";
import { cobrancasJaLancadas, competenciaBRT, receitaOnlineNoMes } from "../lib/recebimentosOnline.js";
import { Store } from "lucide-react";
import { OcupacaoPorTipo, MetasComerciais } from "../components/PainelMetasOcupacao.jsx";

const ICONS = { fatura: Receipt, corresp: Mail, sala: DoorOpen, lead: Target, estoque: AlertCircle };

export default function Dashboard({ go }) {
  const store = useStore();
  const { perfil, franqueados, unidades } = store;
  // O Administrador da plataforma tem um painel próprio (não opera coworking)
  if (perfil === "franqueador") return <DashboardPlataforma franqueados={franqueados} unidades={unidades} go={go} entrarConta={store.enterViewAs} />;

  // KPIs executivos calculados dos DADOS REAIS (competência atual). Zeram sem movimento.
  const ativo = store.activeUnit;
  const comp = getCurrentCompetencia();
  const daUnidade = (arr) => (arr || []).filter((x) => !x.unidadeId || x.unidadeId === ativo);
  const lancs = daUnidade(store.lancamentos);
  const todosClientes = store.clientes || [];
  const clientes = daUnidade(store.clientes);
  const reservas = daUnidade(store.reservas).filter((r) => r.status !== "cancelada");
  const todosPedidos = daUnidade(store.pedidos);
  const boletos = daUnidade(store.boletos);
  const leads = daUnidade(store.leads);
  // Do MÊS CORRENTE (fuso de Brasília) — antes estes cartões somavam desde sempre.
  const noMes = (comp2) => comp2 && comp2.ano === comp.ano && comp2.mes === comp.mes;
  const pedidos = todosPedidos.filter((p) => noMes(competenciaBRT(p.createdAt || p.criadoEm)));
  const reservasDoMes = reservas.filter((r) => noMes(competenciaBRT(r.startAt || r.start_at)));
  const salas = store.salasDe ? store.salasDe(ativo) : [];
  const contratos = store.contratosDe ? store.contratosDe(ativo).filter((c) => c.status === "ativo") : [];
  // Cobranças pagas no Asaas (vazio para quem a RLS não deixa ler).
  const cobrancasUnidade = store.cobrancasDe ? store.cobrancasDe(ativo) : [];
  const jaLancadas = cobrancasJaLancadas(lancs);

  // Fluxo real de 12 meses do ano atual (entradas pagas) — substitui o gráfico procedural.
  // Receita = lançamentos pagos + pagamentos do Asaas que ainda não viraram
  // lançamento pago (cobrança lançada e já baixada não conta duas vezes).
  const asaasNoMes = (ano, mes) => receitaOnlineNoMes(cobrancasUnidade, lancs, ano, mes, jaLancadas).valor;
  // Receita exclui movimentos NÃO comerciais (transferências entre contas,
  // aportes, investimentos) — eles não são faturamento, só não inflam a receita.
  // Regime de COMPETENCIA (mes de referencia do lancamento), pela fonte unica de indicadores.
  const entradasPagas = (ano, mes) => movimentoDoPeriodo(lancs, { ano, mes, regime: "competencia" }).entradas + asaasNoMes(ano, mes);
  const fluxo = MESES.map((label, m) => ({ label, valor: entradasPagas(comp.ano, m) }));
  const receitaAsaasMes = asaasNoMes(comp.ano, comp.mes);
  const maxFluxo = Math.max(1, ...fluxo.map((f) => f.valor));
  const receitaMes = fluxo[comp.mes]?.valor || 0;
  // Mês anterior de verdade (em janeiro é dezembro do ano passado).
  const receitaAnterior = comp.mes === 0 ? entradasPagas(comp.ano - 1, 11) : fluxo[comp.mes - 1]?.valor || 0;
  const deltaMes = receitaAnterior > 0 ? Math.round(((receitaMes - receitaAnterior) / receitaAnterior) * 100) : 0;

  const recorrenteMes = contratos.reduce((s, c) => s + (c.valorMensal || 0), 0);
  const avulsaMes = Math.max(0, receitaMes - recorrenteMes);
  // Carteira de recebíveis pelo MESMO critério da tela de Inadimplência (núcleo
  // financeiro): "a receber" = vencido + a vencer do ano corrente; a projeção
  // futura (2027+) fica à parte e não infla o indicador.
  const _receb = resumoRecebiveis(lancs, hojeSP());
  const aReceber = _receb.vencido.total + _receb.a_vencer.total;
  const aReceberFuturo = _receb.futuro.total;
  const vencidosInad = _receb.itens.filter((x) => x.classe === "vencido");
  // Cliente inadimplente = cliente distinto; titulo sem cliente nao conta como cliente (aparece a parte).
  const inadResumo = inadimplencia(vencidosInad);
  const inadimplentes = inadResumo.clientes;

  const hoje = new Date();
  // Boletos vencidos (tabela de boletos) — usados só nos alertas de fatura.
  const boletosVencidos = boletos.filter((b) => b.status !== "pago" && b.status !== "cancelado" && b.vencimento && new Date(b.vencimento) < hoje);

  const totalMembros = clientes.filter((c) => c.status !== "inativo").length;
  const salasTotal = salas.length;
  const ocupacao = salasTotal ? Math.round((salas.filter((s) => s.contratada).length / salasTotal) * 100) : 0;
  const horasReservadas = reservasDoMes.reduce((s, r) => s + (r.dur || 0), 0);

  const cafeteriaMes = pedidos.reduce((s, p) => s + (p.total || 0), 0);
  const cmvMes = pedidos.reduce((s, p) => s + (p.cmvTotal || 0), 0);
  const margemCafe = cafeteriaMes > 0 ? Math.round(((cafeteriaMes - cmvMes) / cafeteriaMes) * 100) : 0;
  const ticketCafe = pedidos.length ? cafeteriaMes / pedidos.length : 0;

  const leadsNovosN = leads.filter((l) => l.etapa === "novo").length;
  const conversao = leads.length ? Math.round((leads.filter((l) => l.etapa === "fechado").length / leads.length) * 100) : 0;

  // Top salas (por nº de reservas) e top produtos (por quantidade vendida).
  const nomeSala = (id) => salas.find((s) => s.id === id)?.nome || "Sala";
  const topSalas = Object.entries(reservasDoMes.reduce((a, r) => ((a[r.sala] = (a[r.sala] || 0) + 1), a), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => ({ nome: nomeSala(id), n }));
  const topProdutos = Object.entries(pedidos.flatMap((p) => p.itens || []).reduce((a, it) => ((a[it.nome] = (a[it.nome] || 0) + (it.q || 1)), a), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([nome, n]) => ({ nome, n }));

  const stats = [
    { label: `Receita ${MESES[comp.mes]}`, val: fmtShort(receitaMes), delta: `por competência · ${deltaMes >= 0 ? `▲ ${deltaMes}%` : `▼ ${Math.abs(deltaMes)}%`} vs mês anterior${receitaAsaasMes ? ` · ${fmtShort(receitaAsaasMes)} do Asaas` : ""}`, icon: DollarSign, cor: deltaMes >= 0 ? C.green : C.red },
    { label: "Receita recorrente", val: fmtShort(recorrenteMes), delta: `avulsa ${fmtShort(avulsaMes)}`, icon: TrendingUp, cor: C.teal },
    { label: "Contas a receber", val: fmtShort(aReceber), delta: aReceberFuturo > 0 ? `+ ${fmtShort(aReceberFuturo)} projeção futura` : `${vencidosInad.length} título(s) vencido(s)`, icon: Receipt, cor: vencidosInad.length ? C.red : C.cafe },
    { label: "Inadimplentes", val: inadimplentes, delta: inadResumo.titulosSemCliente ? `${inadResumo.titulosSemCliente} título(s) sem cliente à parte` : (inadimplentes ? "acionar cobrança" : "em dia"), icon: AlertCircle, cor: inadimplentes ? C.red : C.green },
    { label: "Ocupação de salas", val: `${ocupacao}%`, delta: `${horasReservadas}h reservadas`, icon: DoorOpen, cor: C.cafe },
    { label: "Cafeteria (mês)", val: fmtShort(cafeteriaMes), delta: `margem ${margemCafe}% · tkt ${fmtShort(ticketCafe)}`, icon: Coffee, cor: C.amber },
    { label: "Clientes ativos", val: totalMembros, delta: totalMembros === 1 ? "1 cliente" : `${totalMembros} clientes`, icon: Users, cor: C.teal },
    { label: "Leads / conversão", val: leadsNovosN, delta: `${conversao}% convertidos`, icon: Target, cor: C.cafe2 || C.cafe },
  ];

  // Alertas inteligentes derivados do estado real (vazio = tudo em dia).
  const alertas = [];
  boletosVencidos
    .slice(0, 3)
    .forEach((b) => alertas.push({ id: "fat" + b.id, tipo: "fatura", cor: C.red, titulo: "Fatura vencida", sub: `${b.sacado} · ${fmt(b.valor)} · acionar cobrança` }));
  const baixo = store.estoqueBaixoDe ? store.estoqueBaixoDe(ativo) : [];
  if (baixo.length) alertas.push({ id: "estbaixo", tipo: "estoque", cor: C.amber, titulo: `${baixo.length} item(ns) no estoque mínimo`, sub: baixo.slice(0, 3).map((i) => i.nome).join(", ") });
  const corrAg = store.correspondenciasDe ? store.correspondenciasDe(ativo).filter((c) => c.status === "aguardando") : [];
  if (corrAg.length) alertas.push({ id: "corr", tipo: "corresp", cor: C.teal2, titulo: `${corrAg.length} correspondência(s) a tratar`, sub: corrAg[0].cliente + (corrAg.length > 1 ? " e outros" : "") });
  const leadsNovos = leads.filter((l) => l.unidadeId === ativo && l.etapa === "novo");
  if (leadsNovos.length) alertas.push({ id: "leads", tipo: "lead", cor: C.cafe, titulo: `${leadsNovos.length} novo(s) lead(s)`, sub: "responder em < 1h aumenta a conversão" });

  // Onboarding: primeiros passos da unidade (aparece só enquanto houver pendência).
  const unidadeU = unidades.find((u) => u.id === ativo);
  const planosU = store.planosDe ? store.planosDe(ativo) : [];
  const usuariosU = store.usuariosDe ? store.usuariosDe(ativo) : [];
  const cfgU = store.configFiscalDe ? store.configFiscalDe(ativo) : null;
  const checklist = [
    { ok: !!unidadeU?.endereco, label: "Dados e endereço da unidade", page: "unidades" },
    { ok: salas.length > 0, label: "Cadastrar salas e espaços", page: "salas" },
    { ok: planosU.length > 0, label: "Cadastrar planos e preços", page: "planos" },
    { ok: usuariosU.length > 0, label: "Adicionar a equipe", page: "equipe" },
    { ok: !!cfgU?.emissaoAtiva, label: "Ativar emissão fiscal (NFS-e)", page: "notafiscal" },
  ];
  const feitos = checklist.filter((c) => c.ok).length;
  const pctOnb = Math.round((feitos / checklist.length) * 100);

  return (
    <div>
      <PageHead
        title="Centro de Comando"
        sub="Operação, vendas, cafeteria, reservas e experiência do cliente em uma única visão."
      />

      {/* Onboarding — primeiros passos (some quando tudo configurado) */}
      {feitos < checklist.length && (
        <Card style={{ marginBottom: 22, background: C.cream }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div>
              <div style={{ fontFamily: serif, fontSize: 19, color: C.text }}>Primeiros passos · {unidadeU?.nome || ""}</div>
              <div style={{ fontSize: 12.5, color: C.text3 }}>Conclua a configuração para operar com tudo funcionando.</div>
            </div>
            <Badge color={C.cafe}>{feitos}/{checklist.length} · {pctOnb}%</Badge>
          </div>
          <div style={{ height: 7, background: C.cream2, borderRadius: 10, overflow: "hidden", marginBottom: 14 }}>
            <div style={{ width: `${pctOnb}%`, height: "100%", background: `linear-gradient(90deg,${C.cafe},${C.teal})`, borderRadius: 10, transition: "width .5s" }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 8 }}>
            {checklist.map((c) => (
              <button key={c.label} type="button" onClick={() => !c.ok && go(c.page)} disabled={c.ok}
                style={{ display: "flex", alignItems: "center", gap: 9, padding: "10px 12px", borderRadius: 10, border: `1px solid ${c.ok ? `${C.green}44` : C.border}`, background: c.ok ? C.greenPale : "#fff", cursor: c.ok ? "default" : "pointer", textAlign: "left" }}>
                {c.ok ? <CheckCircle2 size={17} color={C.green} /> : <span style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${C.gray}`, flexShrink: 0 }} />}
                <span style={{ fontSize: 13, fontWeight: 600, color: c.ok ? C.text3 : C.text, flex: 1 }}>{c.label}</span>
                {!c.ok && <ArrowUpRight size={14} color={C.text4} />}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* KPIs */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
          gap: 16,
          marginBottom: 22,
        }}
      >
        {stats.map((s, i) => (
          <Card key={i} className={`cw-fade cw-fade-${i + 1}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 13, color: C.text3, marginBottom: 8 }}>{s.label}</div>
                <div style={{ fontFamily: serif, fontSize: 28, color: C.text, lineHeight: 1 }}>{s.val}</div>
              </div>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: `${s.cor}16`,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <s.icon size={20} color={s.cor} />
              </div>
            </div>
            <div
              style={{
                marginTop: 12,
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
                color: s.cor,
                fontWeight: 600,
              }}
            >
              <TrendingUp size={13} /> {s.delta}
            </div>
          </Card>
        ))}
      </div>

      {/* Gráfico + Alertas inteligentes */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.6fr 1fr",
          gap: 16,
          marginBottom: 22,
        }}
        className="cw-grid-stack"
      >
        <Card className="cw-fade cw-fade-2">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 18 }}>
            <div>
              <div style={{ fontFamily: serif, fontSize: 20, color: C.text }}>Receita do ano</div>
              <div style={{ fontSize: 13, color: C.text3 }}>Entradas pagas + recebimentos online (Asaas), mês a mês · {unidades.find((u) => u.id === ativo)?.nome || ""}</div>
            </div>
            <Badge color={deltaMes >= 0 ? C.green : C.red}>{deltaMes >= 0 ? "▲" : "▼"} {Math.abs(deltaMes)}% no mês</Badge>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 160, padding: "0 4px" }}>
            {fluxo.map((f, i) => (
              <div key={f.label} title={`${f.label}: ${fmt(f.valor)}`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                <div style={{ height: `${Math.max(2, (f.valor / maxFluxo) * 100)}%`, background: i === comp.mes ? `linear-gradient(180deg,${C.cafe},${C.cafe3})` : `linear-gradient(180deg,${C.teal2},${C.teal3})`, borderRadius: "4px 4px 0 0", transition: "all .3s", opacity: f.valor ? 1 : 0.35 }} />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
            {fluxo.map((f, i) => (
              <div key={f.label} style={{ flex: 1, textAlign: "center", fontSize: 9.5, color: i === comp.mes ? C.cafe : C.text4, fontWeight: i === comp.mes ? 700 : 400 }}>{f.label[0]}</div>
            ))}
          </div>
        </Card>

        <Card className="cw-fade cw-fade-3">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div style={{ fontFamily: serif, fontSize: 20, color: C.text }}>Alertas inteligentes</div>
            <Badge color={alertas.length ? C.amber : C.green}>{alertas.length ? `${alertas.length} ativos` : "tudo em dia"}</Badge>
          </div>
          {alertas.length === 0 && (
            <div style={{ fontSize: 13, color: C.text3, padding: "18px 0", textAlign: "center" }}>
              Nenhum alerta no momento. 🎉
            </div>
          )}
          {alertas.map((a, i) => {
            const Ic = ICONS[a.tipo] || AlertCircle;
            return (
              <div
                key={a.id}
                style={{
                  display: "flex",
                  gap: 12,
                  padding: "11px 0",
                  borderBottom: i < alertas.length - 1 ? `1px solid ${C.border2}` : "none",
                  cursor: "pointer",
                }}
                onClick={() =>
                  go(a.tipo === "fatura" ? "financeiro" : a.tipo === "corresp" ? "corresp" : a.tipo === "lead" ? "crm" : a.tipo === "estoque" ? "estoque" : "reservas")
                }
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: `${a.cor}14`,
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <Ic size={17} color={a.cor} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, color: C.text, fontWeight: 600 }}>{a.titulo}</div>
                  <div style={{ fontSize: 12, color: C.text3, lineHeight: 1.4 }}>{a.sub}</div>
                </div>
                <ArrowUpRight size={15} color={C.text4} style={{ flexShrink: 0, marginTop: 8 }} />
              </div>
            );
          })}
        </Card>
      </div>

      {/* Destaques operacionais */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 22 }} className="cw-grid-stack">
        {[
          { titulo: `Salas mais reservadas · ${MESES[comp.mes]}`, icon: DoorOpen, cor: C.cafe, itens: topSalas, vazio: "Sem reservas neste mês.", acao: "reservas" },
          { titulo: `Produtos mais vendidos · ${MESES[comp.mes]}`, icon: Coffee, cor: C.amber, itens: topProdutos, vazio: "Sem vendas neste mês.", acao: "pdv" },
        ].map((p) => (
          <Card key={p.titulo} className="cw-fade cw-fade-4" style={{ cursor: "pointer" }} onClick={() => go(p.acao)}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <p.icon size={18} color={p.cor} />
              <span style={{ fontFamily: serif, fontSize: 18, color: C.text }}>{p.titulo}</span>
            </div>
            {p.itens.length === 0 ? (
              <div style={{ fontSize: 13, color: C.text4, padding: "10px 0" }}>{p.vazio}</div>
            ) : p.itens.map((it, i) => (
              <div key={it.nome} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: i < p.itens.length - 1 ? `1px solid ${C.border2}` : "none" }}>
                <span style={{ width: 22, height: 22, borderRadius: 7, background: `${p.cor}16`, color: p.cor, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.nome}</span>
                <span style={{ fontSize: 12, color: C.text3 }}>{it.n}{p.acao === "pdv" ? " vend." : " reserva(s)"}</span>
              </div>
            ))}
          </Card>
        ))}
      </div>

      {/* Ocupação por tipo de espaço e metas comerciais */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 22 }} className="cw-grid-stack">
        <OcupacaoPorTipo salas={salas} reservasDoMes={reservasDoMes} comp={comp} />
        <MetasComerciais store={store} unidadeId={ativo} comp={comp} lancamentos={lancs} clientes={clientes} />
      </div>

      {/* Unidades */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
        {unidades.map((u, i) => {
          const salasU = store.salasDe ? store.salasDe(u.id) : [];
          const uSalas = salasU.length;
          const uOcup = uSalas ? Math.round((salasU.filter((s) => s.contratada).length / uSalas) * 100) : 0;
          // Usa as listas COMPLETAS: `clientes`/`lancs` já vêm filtrados pela
          // unidade ativa e zeravam o cartão das outras unidades.
          const { membros: uMembros, receitaMes: uReceita } = resumoDaUnidade(u.id, { clientes: todosClientes, lancamentos: store.lancamentos || [], ano: comp.ano, mes: comp.mes });
          // Receita do mês corrente (o rótulo diz o mês), não "desde sempre".
          return (
          <Card
            key={u.id}
            className={`cw-fade cw-fade-${i + 3}`}
            style={{ cursor: "pointer" }}
            onClick={() => go("unidades")}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: `${u.cor}16`,
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <Building2 size={22} color={u.cor} />
                </div>
                <div>
                  <div style={{ fontFamily: serif, fontSize: 19, color: C.text }}>{u.nome}</div>
                  <div
                    style={{
                      fontSize: 12,
                      color: C.text3,
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <MapPin size={11} /> {u.endereco}
                  </div>
                </div>
              </div>
              <ArrowUpRight size={18} color={C.text4} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 8 }}>
              <span style={{ color: C.text3 }}>Ocupação</span>
              <span style={{ color: C.text, fontWeight: 600 }}>{uOcup}%</span>
            </div>
            <div style={{ height: 7, background: C.cream2, borderRadius: 10, overflow: "hidden" }}>
              <div
                style={{
                  width: `${uOcup}%`,
                  height: "100%",
                  background: `linear-gradient(90deg,${u.cor},${u.cor}aa)`,
                  borderRadius: 10,
                  transition: "width .6s",
                }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 13 }}>
              <div>
                <span style={{ color: C.text3 }}>Salas </span>
                <b>{uSalas}</b>
              </div>
              <div>
                <span style={{ color: C.text3 }}>Membros </span>
                <b>{uMembros}</b>
              </div>
              <div>
                <span style={{ color: C.text3 }}>Receita {MESES[comp.mes]} </span>
                <b>{fmtShort(uReceita)}</b>
              </div>
            </div>
          </Card>
          );
        })}
      </div>
    </div>
  );
}

// Painel do Administrador da plataforma (vendedor do app) — não opera coworking
function DashboardPlataforma({ franqueados, unidades, go, entrarConta }) {
  const mrr = franqueados.reduce((s, f) => s + (f.mensalidade || 0), 0);
  const comUnidade = franqueados.filter((f) => unidades.some((u) => u.franqueadoId === f.id)).length;
  const ticketConta = franqueados.length ? mrr / franqueados.length : 0;
  const kpis = [
    { label: "Contas (coworkings)", val: franqueados.length, icon: Store, cor: C.cafe, sub: `${comUnidade} com unidade ativa` },
    { label: "Unidades na plataforma", val: unidades.length, icon: Building2, cor: C.teal, sub: "" },
    { label: "MRR da plataforma", val: fmt(mrr), icon: DollarSign, cor: C.green, sub: `ARR ${fmt(mrr * 12)}` },
    { label: "Ticket médio / conta", val: fmt(ticketConta), icon: TrendingUp, cor: C.amber, sub: "mensalidade média" },
  ];
  return (
    <div>
      <PageHead title="Plataforma CafeWorking" sub="Painel do administrador: contas que assinam o app e faturamento da plataforma. (O admin não opera coworking — use 'Entrar' numa conta.)" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16, marginBottom: 22 }}>
        {kpis.map((k, i) => (
          <Card key={i} className={`cw-fade cw-fade-${i + 1}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 13, color: C.text3 }}>{k.label}</div>
                <div style={{ fontFamily: serif, fontSize: 26, color: C.text, marginTop: 6 }}>{k.val}</div>
                {k.sub && <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>{k.sub}</div>}
              </div>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: `${k.cor}16`, display: "grid", placeItems: "center" }}>
                <k.icon size={20} color={k.cor} />
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontFamily: serif, fontSize: 19 }}>Contas assinantes</span>
          <Btn onClick={() => go("franqueados")} style={{ padding: "8px 14px", fontSize: 13 }}>Gerenciar contas</Btn>
        </div>
        {franqueados.map((f, i) => {
          const nUnid = unidades.filter((u) => u.franqueadoId === f.id).length;
          const saudavel = nUnid > 0;
          return (
            <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: 16, borderBottom: i < franqueados.length - 1 ? `1px solid ${C.border2}` : "none", flexWrap: "wrap" }}>
              <div style={{ width: 42, height: 42, borderRadius: "50%", background: "#B8862F", color: "#fff", display: "grid", placeItems: "center", fontFamily: serif, fontSize: 18, flexShrink: 0 }}>{f.nome.charAt(0)}</div>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{f.nome}</span>
                  <span title={saudavel ? "Operando" : "Sem unidade configurada"} style={{ width: 8, height: 8, borderRadius: "50%", background: saudavel ? C.green : C.amber, flexShrink: 0 }} />
                </div>
                <div style={{ fontSize: 12, color: C.text3 }}>Master: {f.master || "—"} · {nUnid} unidade{nUnid === 1 ? "" : "s"}</div>
              </div>
              <Badge color={C.green}>{f.plano} · {fmt(f.mensalidade || 0)}/mês</Badge>
              {entrarConta && (
                <Btn variant="ghost" style={{ padding: "8px 12px", fontSize: 13 }} onClick={() => { entrarConta(f.id); go("dash"); }}>
                  <ArrowUpRight size={14} /> Entrar
                </Btn>
              )}
            </div>
          );
        })}
        {franqueados.length === 0 && <div style={{ padding: 24, textAlign: "center", color: C.text4, fontSize: 13 }}>Nenhuma conta ainda. Cadastre em "Contas".</div>}
      </Card>
    </div>
  );
}
