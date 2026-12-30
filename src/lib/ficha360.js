// ============================================================================
// ficha360.js — visão única de um cliente (contratos, financeiro, cobranças,
// notas, reservas e alertas), montada só dos dados que o app já tem.
//
// Um registro é "do cliente" quando: (1) tem o id do cliente; ou, SÓ se não
// traz id, (2) tem o mesmo CPF/CNPJ; ou (3) o mesmo nome (sem acento e caixa).
// Registro com id de OUTRO cliente nunca casa, mesmo com nome igual.
// Puro e sem React (tests/ficha360.test.js).
// ============================================================================
import { resumoRecebiveis, hojeSP, dataCaixa, vencimentoReal } from "./financeiro.js";
import { ehOperacional } from "./indicadores.js";
import { ehTeste } from "./financeiro.js";

const soDigitos = (s) => String(s || "").replace(/\D/g, "");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** O registro pertence a este cliente? campos: { id, doc, nome } do registro. */
export function ehDoCliente(cli, { id, doc, nome } = {}) {
  if (!cli) return false;
  if (id) return id === cli.id;
  const dCli = soDigitos(cli.cnpj || cli.documento);
  const dReg = soDigitos(doc);
  if (dCli.length >= 11 && dReg && dReg === dCli) return true;
  const nCli = norm(cli.nome);
  return Boolean(nCli) && norm(nome) === nCli;
}

const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const compDe = (l, hoje) => (Number(l.ano) || hoje.ano) * 12 + (Number(l.mes) || 0);

/**
 * dados: { contratos, lancamentos, boletos, notas, reservas, compFimContrato(c)? }
 * Devolve { contratos, financeiro, boletos, notas, reservas, alertas }.
 */
export function fichaDoCliente(cli, dados = {}, hoje = hojeSP()) {
  const { contratos = [], lancamentos = [], boletos = [], notas = [], reservas = [], compFimContrato } = dados;
  const compAtual = hoje.ano * 12 + hoje.mes;

  const meusContratos = contratos.filter((c) => ehDoCliente(cli, { id: c.clienteId, doc: c.documento, nome: c.cliente }));
  const meusLancs = lancamentos.filter((l) => l.tipo === "entrada" && !ehTeste(l) && ehDoCliente(cli, { id: l.clienteId, nome: l.clienteNome }));
  const meusBoletos = boletos.filter((b) => ehDoCliente(cli, { doc: b.sacadoDocumento, nome: b.sacado }));
  const minhasNotas = notas.filter((n) => ehDoCliente(cli, { doc: n.tomadorDoc, nome: n.tomador }));
  const minhasReservas = reservas.filter((r) => ehDoCliente(cli, { id: r.clienteId, nome: r.clienteId ? "" : r.cliente }));

  // Financeiro: carteira (vencido + a vencer) e o que já foi pago no ano.
  const rec = resumoRecebiveis(meusLancs, hoje);
  const pagoAno = meusLancs.filter((l) => {
    if (l.status !== "pago" || !ehOperacional(l)) return false;
    const c = dataCaixa(l);
    return c && c.ano === hoje.ano;
  }).reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const vencidos = rec.itens.filter((x) => x.classe === "vencido");
  const ultimos = meusLancs.slice().sort((a, b) => compDe(b, hoje) - compDe(a, hoje)).slice(0, 6)
    .map((l) => ({ id: l.id, descricao: l.descricao || "—", valor: Number(l.valor) || 0, status: l.status, mes: Number(l.mes) || 0, ano: Number(l.ano) || hoje.ano, venc: vencimentoReal(l) }));

  // Reservas: próximas (a partir de agora) e total.
  const agora = Date.now();
  const proximas = minhasReservas.filter((r) => r.status !== "cancelada" && Date.parse(r.startAt || r.start_at || "") >= agora)
    .sort((a, b) => Date.parse(a.startAt || a.start_at) - Date.parse(b.startAt || b.start_at)).slice(0, 5);

  // Alertas do cliente.
  const alertas = [];
  const ativos = meusContratos.filter((c) => c.status === "ativo");
  if (vencidos.length) alertas.push({ tipo: "inadimplencia", nivel: "alta", texto: `${vencidos.length} título(s) vencido(s)` });
  for (const c of ativos) {
    const fim = compFimContrato ? compFimContrato(c) : null;
    if (fim != null && fim <= compAtual) alertas.push({ tipo: "contrato_vencido", nivel: "alta", texto: "Contrato ativo com vigência vencida: renovar ou encerrar" });
    else if (fim != null && fim <= compAtual + 2) alertas.push({ tipo: "contrato_vencendo", nivel: "media", texto: "Contrato vence em até 3 meses" });
    const temParcelaNoMes = meusLancs.some((l) => l.contratoId === c.id && compDe(l, hoje) === compAtual);
    if (!temParcelaNoMes && Number(c.valorMensal) > 0 && (fim == null || fim >= compAtual)) alertas.push({ tipo: "sem_faturamento", nivel: "media", texto: "Contrato ativo sem parcela no mês atual" });
  }
  if (!ativos.length && cli?.status === "ativo") alertas.push({ tipo: "sem_contrato", nivel: "baixa", texto: "Cliente ativo sem contrato ativo cadastrado" });
  if (!cli?.email) alertas.push({ tipo: "sem_email", nivel: "media", texto: "Sem e-mail: cobranças e avisos não chegam" });
  if (!soDigitos(cli?.cnpj || cli?.documento)) alertas.push({ tipo: "sem_documento", nivel: "media", texto: "Sem CPF/CNPJ: não dá para emitir boleto nem nota" });

  return {
    contratos: meusContratos.map((c) => ({
      id: c.id, status: c.status, plano: c.plano || "", valorMensal: Number(c.valorMensal) || 0,
      fim: compFimContrato ? compFimContrato(c) : null,
    })),
    financeiro: {
      aberto: rec.vencido.total + rec.a_vencer.total, vencido: rec.vencido.total, titulosVencidos: vencidos.length,
      pagoAno, ultimos,
    },
    boletos: meusBoletos.map((b) => ({ id: b.id, valor: Number(b.valor) || 0, status: b.status, vencimento: b.vencimento, venc: dataBR(b.vencimento) }))
      .sort((a, b) => String(b.vencimento).localeCompare(String(a.vencimento))).slice(0, 6),
    notas: minhasNotas.map((n) => ({ id: n.id, numero: n.numero || "", valor: Number(n.valor) || 0, status: n.status, descricao: n.descricao || "" })).slice(0, 6),
    reservas: { proximas, total: minhasReservas.length },
    alertas,
  };
}
