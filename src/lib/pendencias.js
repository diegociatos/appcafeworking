// ============================================================================
// pendencias.js — Central de Pendências (fila única de trabalho da unidade).
//
// Reúne pendências financeiras, comerciais e operacionais numa lista só, cada
// uma com: tipo, prioridade, cliente ou registro, responsável, data de
// identificação, prazo, status, ação necessária e a tela onde se resolve.
//
// Uma ocorrência aparece UMA vez: cada lançamento entra na primeira categoria
// que o descreve (vencido > vencimento inconsistente > a faturar > sem cliente
// > a conferir), nunca em duas. Categorias em massa (sem cliente, a conferir)
// viram um item com a contagem e a lista dentro, para não afogar a fila.
//
// Puro e sem React (tests/pendencias.test.js). O que a equipe registra à mão
// (status, responsável, prazo, nota) vem à parte, em `trabalho`, e é aplicado
// por cima com aplicarTrabalho(): resolver a pendência de verdade é corrigir a
// origem (receber, faturar, atender); o status manual só organiza o trabalho.
// ============================================================================
import { resumoRecebiveis, ehNaoComercial, ehTeste, dataCaixa } from "./financeiro.js";

export const AREAS = {
  financeira: { id: "financeira", rotulo: "Financeira", responsavel: "Financeiro" },
  comercial: { id: "comercial", rotulo: "Comercial", responsavel: "Comercial" },
  operacional: { id: "operacional", rotulo: "Operacional", responsavel: "Recepção" },
};
export const PRIORIDADES = { alta: "Alta", media: "Média", baixa: "Baixa" };
export const STATUS_TRABALHO = {
  aberta: "Aberta", em_andamento: "Em andamento", adiada: "Adiada", resolvida: "Resolvida",
};
const ORDEM_PRIORIDADE = { alta: 0, media: 1, baixa: 2 };

const dois = (n) => String(n).padStart(2, "0");
const isoDe = ({ ano, mes, dia }) => `${ano}-${dois(mes + 1)}-${dois(dia)}`;
const diasEntre = (aISO, hoje) => {
  if (!aISO) return null;
  const [y, m, d] = aISO.split("-").map(Number);
  return Math.round((Date.UTC(hoje.ano, hoje.mes, hoje.dia) - Date.UTC(y, m - 1, d)) / 86400000);
};
const ultimoDiaISO = (ano, mes) => isoDe({ ano, mes, dia: new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate() });

/** "27/05" ou "27/05/2026" → ISO. Sem ano, vale o ano mais recente que não caia no futuro. */
export function dataLeadISO(txt, hoje) {
  const m = String(txt || "").trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return "";
  const dia = +m[1], mes = +m[2] - 1;
  let ano = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : hoje.ano;
  if (!m[3] && Date.UTC(ano, mes, dia) > Date.UTC(hoje.ano, hoje.mes, hoje.dia)) ano -= 1;
  return isoDe({ ano, mes, dia });
}

/**
 * Monta as pendências da unidade.
 * dados: { lancamentos, contratos, leads, correspondencias, reservas, estoque, nomeCliente(l), fimDoContrato(c) → {comp, ano, mes} }
 */
export function montarPendencias(dados, hoje) {
  const {
    lancamentos = [], contratos = [], leads = [], correspondencias = [], reservas = [], estoque = [],
    nomeCliente = (l) => l.clienteNome || "", fimDoContrato = () => null,
  } = dados;
  const compAtual = hoje.ano * 12 + hoje.mes;
  const out = [];
  const usados = new Set(); // lançamentos já descritos por outra pendência
  const add = (p) => out.push({ responsavelPadrao: AREAS[p.area].responsavel, quantidade: 1, itens: [], ...p });

  // --- Financeiras -------------------------------------------------------
  const resumo = resumoRecebiveis(lancamentos, hoje);
  for (const x of resumo.itens.filter((i) => i.classe === "vencido")) {
    usados.add(x.l.id);
    add({
      chave: `lanc:${x.l.id}:vencido`, area: "financeira", tipo: "Inadimplência",
      prioridade: x.diasAtraso >= 15 ? "alta" : "media",
      registro: x.l.descricao || "Título vencido", cliente: nomeCliente(x.l) || "", valor: x.saldo,
      identificadaEm: isoDe(x.venc), prazo: isoDe(x.venc), detalhe: `${x.diasAtraso} dia(s) de atraso`,
      acao: "Cobrar o cliente", destino: { page: "financeiro", finTab: "inadimplencia" },
    });
  }
  for (const x of resumo.itens.filter((i) => i.classe === "inconsistente")) {
    usados.add(x.l.id);
    add({
      chave: `lanc:${x.l.id}:vencimento`, area: "financeira", tipo: "Vencimento inconsistente", prioridade: "media",
      registro: x.l.descricao || "Título sem vencimento válido", cliente: nomeCliente(x.l) || "", valor: x.saldo,
      identificadaEm: "", prazo: "", detalhe: "sem data de vencimento válida",
      acao: "Corrigir o vencimento", destino: { page: "financeiro", finTab: "inadimplencia" },
    });
  }
  for (const l of lancamentos) {
    if (usados.has(l.id)) continue;
    const comp = (Number(l.ano) || hoje.ano) * 12 + (Number(l.mes) || 0);
    if (l.tipo === "entrada" && l.status === "previsto" && l.contratoId && !l.cobrancaId && !l.boletoId && !ehTeste(l) && comp <= compAtual) {
      usados.add(l.id);
      add({
        chave: `lanc:${l.id}:faturar`, area: "financeira", tipo: "Parcela a faturar", prioridade: comp < compAtual ? "alta" : "media",
        registro: l.descricao || "Parcela de contrato", cliente: nomeCliente(l) || "", valor: Number(l.valor) || 0,
        identificadaEm: `${Number(l.ano) || hoje.ano}-${dois((Number(l.mes) || 0) + 1)}-01`, prazo: ultimoDiaISO(Number(l.ano) || hoje.ano, Number(l.mes) || 0),
        detalhe: "provisionada sem cobrança emitida", acao: "Emitir a cobrança", destino: { page: "financeiro", finTab: "contratos" },
      });
    }
  }
  const semCliente = lancamentos.filter((l) => !usados.has(l.id) && l.tipo === "entrada" && l.status === "pago" && !l.clienteId && !ehNaoComercial(l) && !ehTeste(l));
  if (semCliente.length) {
    semCliente.forEach((l) => usados.add(l.id));
    add({
      chave: "lote:sem-cliente", area: "financeira", tipo: "Recebimentos sem cliente", prioridade: "baixa",
      registro: `${semCliente.length} recebimento(s) sem cliente`, cliente: "", valor: semCliente.reduce((s, l) => s + (Number(l.valor) || 0), 0),
      identificadaEm: "", prazo: "", quantidade: semCliente.length,
      itens: semCliente.map((l) => ({ id: l.id, nome: l.descricao || "—", valor: Number(l.valor) || 0 })),
      acao: "Vincular ao cliente", destino: { page: "financeiro", finTab: "recebimentos" },
    });
  }
  const aConferir = lancamentos.filter((l) => {
    if (usados.has(l.id) || l.status !== "pago" || l.conferidoExtrato || ehTeste(l)) return false;
    const c = dataCaixa(l);
    return c && c.ano === hoje.ano && c.mes === hoje.mes;
  });
  if (aConferir.length) {
    add({
      chave: "lote:conferir-extrato", area: "financeira", tipo: "Conferência do extrato", prioridade: "baixa",
      registro: `${aConferir.length} movimento(s) do mês a conferir`, cliente: "", valor: aConferir.reduce((s, l) => s + (Number(l.valor) || 0), 0),
      identificadaEm: "", prazo: ultimoDiaISO(hoje.ano, hoje.mes), quantidade: aConferir.length,
      itens: aConferir.map((l) => ({ id: l.id, nome: l.descricao || l.categoria || "—", valor: Number(l.valor) || 0 })),
      acao: "Conferir no extrato", destino: { page: "financeiro", finTab: "conciliacao" },
    });
  }

  // Contratos: a renovar e ativos sem faturamento no mês.
  const ativos = contratos.filter((c) => c.status === "ativo");
  for (const c of ativos) {
    const fim = fimDoContrato(c);
    if (fim && fim.comp <= compAtual + 2) {
      add({
        chave: `contrato:${c.id}:renovar`, area: "financeira", tipo: "Contrato a renovar", prioridade: fim.comp <= compAtual ? "alta" : "media",
        registro: c.cliente || "Contrato", cliente: c.cliente || "", valor: Number(c.valorMensal) || 0,
        identificadaEm: "", prazo: ultimoDiaISO(fim.ano, fim.mes), detalhe: fim.comp < compAtual ? "contrato vencido" : "vence em breve",
        acao: "Renovar ou encerrar", destino: { page: "financeiro", finTab: "contratos" },
      });
    }
    const temParcelaNoMes = lancamentos.some((l) => l.contratoId === c.id && !ehTeste(l) && (Number(l.ano) || hoje.ano) * 12 + (Number(l.mes) || 0) === compAtual);
    if (!temParcelaNoMes && Number(c.valorMensal) > 0 && (!fim || fim.comp >= compAtual)) {
      add({
        chave: `contrato:${c.id}:sem-faturamento`, area: "financeira", tipo: "Contrato ativo sem faturamento", prioridade: "media",
        registro: c.cliente || "Contrato", cliente: c.cliente || "", valor: Number(c.valorMensal) || 0,
        identificadaEm: `${hoje.ano}-${dois(hoje.mes + 1)}-01`, prazo: ultimoDiaISO(hoje.ano, hoje.mes), detalhe: "sem parcela no mês atual",
        acao: "Gerar a parcela do mês", destino: { page: "financeiro", finTab: "contratos" },
      });
    }
  }

  // --- Comerciais --------------------------------------------------------
  for (const l of leads) {
    if (["fechado", "perdido"].includes(l.etapa)) continue;
    const desde = (l.createdAt || "").slice(0, 10) || dataLeadISO(l.desde, hoje);
    const dias = diasEntre(desde, hoje);
    let tipo = null, prioridade = "baixa", acao = "";
    if (l.etapa === "novo") { tipo = "Lead sem contato"; prioridade = dias != null && dias >= 3 ? "alta" : "media"; acao = "Fazer o primeiro contato"; }
    else if (l.etapa === "contato") { if (dias != null && dias >= 7) { tipo = "Lead parado em contato"; prioridade = "media"; acao = "Retomar a conversa"; } }
    else if (l.etapa === "proposta") { if (dias != null && dias >= 5) { tipo = "Proposta sem retorno"; prioridade = "alta"; acao = "Cobrar o retorno da proposta"; } }
    if (!tipo) continue;
    add({
      chave: `lead:${l.id}`, area: "comercial", tipo, prioridade, registro: l.interesse || "Lead", cliente: l.nome || "", valor: Number(l.valor) || 0,
      identificadaEm: desde, prazo: "", detalhe: dias != null ? `${dias} dia(s) na etapa` : "", acao, destino: { page: "crm" },
    });
  }

  // --- Operacionais ------------------------------------------------------
  for (const c of correspondencias) {
    if (c.status !== "aguardando") continue;
    add({
      chave: `corresp:${c.id}`, area: "operacional", tipo: "Correspondência a notificar", prioridade: c.urgente ? "alta" : "media",
      registro: `${c.tipo || "Correspondência"} de ${c.remetente || "remetente não informado"}`, cliente: c.cliente || "", valor: 0,
      identificadaEm: (c.recebidoEm || "").slice(0, 10), prazo: "", detalhe: c.urgente ? "marcada como urgente" : "",
      acao: "Notificar o cliente", destino: { page: "corresp" },
    });
  }
  for (const r of reservas) {
    if (r.origem !== "app" || r.vista || r.status === "cancelada") continue;
    add({
      chave: `reserva:${r.id}`, area: "operacional", tipo: "Reserva nova para conferir", prioridade: "media",
      registro: r.titulo || r.sala || "Reserva", cliente: r.clienteNome || r.cliente || "", valor: 0,
      identificadaEm: (r.createdAt || "").slice(0, 10), prazo: (r.startAt || r.start_at || "").slice(0, 10), acao: "Conferir a reserva", destino: { page: "reservas" },
    });
  }
  for (const e of estoque) {
    if (!(Number(e.quantidade) <= Number(e.estoqueMinimo))) continue;
    add({
      chave: `estoque:${e.id}`, area: "operacional", tipo: "Estoque baixo", prioridade: Number(e.quantidade) <= 0 ? "alta" : "media",
      registro: e.nome || "Item de estoque", cliente: "", valor: 0, identificadaEm: "", prazo: "",
      detalhe: `${e.quantidade ?? 0} em estoque (mínimo ${e.estoqueMinimo ?? 0})`, acao: "Repor o estoque", destino: { page: "estoque" },
    });
  }

  return out;
}

/** Junta o que a equipe registrou (status, responsável, prazo, nota) e calcula a situação. */
export function aplicarTrabalho(pendencias, trabalho = [], hoje) {
  const porChave = new Map(trabalho.map((t) => [t.chave, t]));
  const hojeISO = isoDe(hoje);
  return pendencias.map((p) => {
    const t = porChave.get(p.chave) || {};
    const status = STATUS_TRABALHO[t.status] ? t.status : "aberta";
    const prazo = t.prazo || p.prazo || "";
    let situacao = status;
    if (status === "aberta" || status === "em_andamento") {
      if (prazo && prazo < hojeISO) situacao = "atrasada";
    } else if (status === "adiada" && (!t.prazo || t.prazo <= hojeISO)) {
      situacao = "aberta"; // adiamento acabou: volta para a fila
    }
    return { ...p, status, situacao, prazo, responsavel: t.responsavel || p.responsavelPadrao, nota: t.nota || "" };
  });
}

/** Fila de trabalho: ordena por prioridade, depois por prazo (sem prazo por último). */
export function ordenarFila(lista) {
  return lista.slice().sort((a, b) => (ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade])
    || (a.prazo || "9999").localeCompare(b.prazo || "9999") || a.chave.localeCompare(b.chave));
}

/** Contagens da fila (só o que ainda pede ação: não conta resolvida nem adiada). */
export function resumoPendencias(lista) {
  const abertas = lista.filter((p) => ["aberta", "em_andamento", "atrasada"].includes(p.situacao));
  const por = (campo) => abertas.reduce((m, p) => ({ ...m, [p[campo]]: (m[p[campo]] || 0) + 1 }), {});
  return {
    abertas: abertas.length, atrasadas: abertas.filter((p) => p.situacao === "atrasada").length,
    porArea: por("area"), porPrioridade: por("prioridade"),
  };
}
