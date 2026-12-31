// ============================================================================
// Busca global do cabeçalho (auditoria 30/12, seção 18). Pura e sem React.
//
//   • ignora acento e maiúscula; várias palavras = todas precisam aparecer;
//   • CPF/CNPJ/número acha com ou sem pontuação (a partir de 4 dígitos);
//   • cobre clientes, contratos, boletos e cobranças, notas fiscais, salas,
//     leads, pedidos e unidades;
//   • só devolve o que o perfil pode abrir (`pode.pagina`) e ler (`pode.entidade`);
//   • cada resultado diz a tela e, no Financeiro, a aba.
// ============================================================================

const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const soDigitos = (s) => String(s ?? "").replace(/\D/g, "");

export const MIN_CARACTERES = 2;
export const LIMITE_POR_GRUPO = 5;

/** Ordem em que os grupos aparecem. */
export const GRUPOS = {
  cliente: { label: "Clientes", page: "clientes" },
  contrato: { label: "Contratos", page: "financeiro", finTab: "contratos" },
  titulo: { label: "Boletos e Cobranças", page: "financeiro", finTab: "faturamento" },
  nota: { label: "Notas Fiscais", page: "notafiscal" },
  sala: { label: "Salas", page: "salas" },
  lead: { label: "Leads (CRM)", page: "crm" },
  pedido: { label: "Pedidos (PDV)", page: "pdv" },
  unidade: { label: "Unidades", page: "unidades" },
};

/**
 * Casa a consulta com os campos de texto e os de número. Devolve 0 (não casa) ou uma
 * pontuação: nome começando pela busca vale mais que o texto só conter.
 */
export function pontuar(consulta, textos = [], numeros = []) {
  const q = semAcento(consulta);
  const termos = q.split(/\s+/).filter(Boolean);
  if (!termos.length) return 0;
  const palheiro = textos.map(semAcento).filter(Boolean);
  const todo = palheiro.join(" | ");
  const digitos = soDigitos(consulta);
  if (digitos.length >= 4 && digitos.length === q.replace(/[\s.\-/]/g, "").length) {
    const hit = numeros.map(soDigitos).some((n) => n && n.includes(digitos));
    if (hit) return 3;
  }
  if (!termos.every((t) => todo.includes(t))) return 0;
  if (palheiro[0]?.startsWith(q)) return 4;
  if (palheiro[0]?.includes(q)) return 3;
  return 2;
}

const moeda = (v) => `R$ ${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};
const juntar = (...p) => p.filter(Boolean).join(" · ");

/**
 * `dados`: { clientes, contratos, boletos, cobrancas, notas, salas, leads, pedidos, unidades }
 * `pode`:  { pagina(id) → bool, entidade(nome) → bool }
 * Devolve [{ tipo, label, itens: [{ tipo, id, titulo, sub, page, finTab?, unidadeId }] }].
 */
export function buscarGlobal(consulta, dados = {}, { pode = {}, nomeUnidade = () => "", limite = LIMITE_POR_GRUPO } = {}) {
  if (semAcento(consulta).length < MIN_CARACTERES) return [];
  const paginaOk = (p) => (pode.pagina ? pode.pagina(p) : true);
  const entidadeOk = (e) => (pode.entidade ? pode.entidade(e) : true);
  const grupos = [];
  const add = (tipo, itens) => {
    const meta = GRUPOS[tipo];
    if (!itens.length || !paginaOk(meta.page)) return;
    const top = itens.sort((a, b) => b.pontos - a.pontos).slice(0, limite).map((x) => {
      const r = { ...x, tipo, page: meta.page, ...(meta.finTab ? { finTab: meta.finTab } : {}) };
      delete r.pontos;
      return r;
    });
    grupos.push({ tipo, label: meta.label, itens: top });
  };
  const achar = (lista, fn) => (lista || []).map((x) => ({ ...fn(x) })).filter((r) => r.pontos > 0);

  add("cliente", achar(dados.clientes, (c) => ({
    pontos: pontuar(consulta, [c.nome, c.email], [c.cnpj, c.documento]),
    id: c.id, titulo: c.nome, sub: juntar(c.cnpj || c.documento, c.unidade || nomeUnidade(c.unidadeId)), unidadeId: c.unidadeId,
  })));
  if (entidadeOk("contratos")) {
    add("contrato", achar(dados.contratos, (c) => ({
      pontos: pontuar(consulta, [c.cliente, c.plano], [c.documento]),
      id: c.id, titulo: `Contrato · ${c.cliente || "sem nome"}`, sub: juntar(c.plano, c.status, nomeUnidade(c.unidadeId)), unidadeId: c.unidadeId,
    })));
  }
  if (entidadeOk("lancamentos")) {
    const boletos = achar(dados.boletos, (b) => ({
      pontos: pontuar(consulta, [b.sacado], [b.sacadoDocumento, b.linhaDigitavel]),
      id: `b:${b.id}`, titulo: `Boleto · ${b.sacado || "sem nome"}`, sub: juntar(moeda(b.valor), b.vencimento && `vence ${dataBR(b.vencimento)}`, b.status), unidadeId: b.unidadeId,
    }));
    const cobrancas = achar((dados.cobrancas || []).filter((c) => !c.teste), (c) => ({
      pontos: pontuar(consulta, [c.cliente], [c.documento]),
      id: `c:${c.id}`, titulo: `Cobrança · ${c.cliente || "sem nome"}`, sub: juntar(moeda(c.valor), c.vencimento && `vence ${dataBR(c.vencimento)}`, c.status), unidadeId: c.unidadeId,
    }));
    add("titulo", [...boletos, ...cobrancas]);
  }
  add("nota", achar(dados.notas, (n) => ({
    pontos: pontuar(consulta, [n.tomador, n.descricao], [n.tomadorDoc, n.numero]),
    id: n.id, titulo: `Nota ${n.numero ? `Nº ${n.numero}` : ""} · ${n.tomador || "sem tomador"}`.replace("  ", " "), sub: juntar(moeda(n.valor), n.status), unidadeId: n.unidadeId,
  })));
  add("sala", achar(dados.salas, (s) => ({
    pontos: pontuar(consulta, [s.nome, s.tipo]), id: s.id, titulo: s.nome, sub: juntar(s.tipo, nomeUnidade(s.unidadeId)), unidadeId: s.unidadeId,
  })));
  add("lead", achar(dados.leads, (l) => ({
    pontos: pontuar(consulta, [l.nome, l.empresa, l.interesse], [l.telefone, l.documento]),
    id: l.id, titulo: l.nome, sub: juntar(l.empresa, l.interesse), unidadeId: l.unidadeId,
  })));
  add("pedido", achar(dados.pedidos, (p) => ({
    pontos: pontuar(consulta, [p.cliente, ...(p.itens || []).map((i) => i.nome)]),
    id: p.id, titulo: `Pedido · ${p.cliente || "balcão"}`, sub: juntar(`${(p.itens || []).reduce((s, i) => s + (i.q || 1), 0)} itens`, moeda(p.total)), unidadeId: p.unidadeId,
  })));
  add("unidade", achar(dados.unidades, (u) => ({
    pontos: pontuar(consulta, [u.nome, u.endereco]), id: u.id, titulo: u.nome, sub: u.endereco, unidadeId: u.id,
  })));
  return grupos;
}
