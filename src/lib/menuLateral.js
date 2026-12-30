// ============================================================================
// Menu lateral da equipe — regras puras.
//
// Recebe os grupos do menu JÁ filtrados por permissão e as seções do Financeiro
// (FIN_GRUPOS). Quem tem o Financeiro vê as seções dele à vista, agrupadas em
// Recebimentos, Pagamentos, Notas Fiscais, Conferência e Cadastros; quem não tem
// vê o menu de sempre. Nada aqui concede acesso: só reorganiza o que já veio.
// ============================================================================

const tab = (id) => ({ finTab: id });
const pag = (id) => ({ page: id });

const GRUPOS_FIN = [
  { id: "principal", label: "", ordem: ["visao", "dre", "extrato", "transferencias", "controladoria", "provisao", "pendencias"].map(tab) },
  { id: "recebimentos", label: "Recebimentos", ordem: [
    tab("faturamento"), tab("receber"), tab("contratos"), tab("central"), tab("inadimplencia"),
    pag("boletos"), pag("cobrancas"), pag("clientes"),
  ] },
  { id: "pagamentos", label: "Pagamentos", ordem: [tab("pagar"), tab("fornecedores")] },
  { id: "notas", label: "Notas Fiscais", ordem: [pag("notafiscal")] },
  { id: "conferencia", label: "Conferência", ordem: ["conciliacao", "inconsistencias", "recebimentos", "online", "confirmacoes", "repasses"].map(tab) },
  { id: "cadastros", label: "Cadastros", ordem: ["bancos", "categorias", "anexos", "lixeira"].map(tab) },
];

const SIGLAS = {
  // telas
  painel_parceiro: "PU", minha_unidade_parceira: "CU", conversas_unidade: "CV", dash: "DB", franqueados: "CO",
  parceiros: "PA", crm: "LE", planos: "PS", tabela_nacional: "TN", assinaturas: "AC", aberturas: "AE",
  unidades: "UN", equipe: "EQ", auditoria: "AU", patrimonio: "PT", salas: "SA", reservas: "RE", corresp: "CR",
  impressoes: "IM", pdv: "PD", kds: "KD", catalogo: "PC", estoque: "ES", eventos: "EV", clientes: "CL",
  controladoria_grupo: "CG", financeiro: "FI", boletos: "BO", cobrancas: "CP", notafiscal: "NF", area: "AR",
  // seções do Financeiro
  visao: "VG", faturamento: "FT", pendencias: "PE", extrato: "FC", conciliacao: "CB", receber: "VD", pagar: "PG",
  inadimplencia: "IN", central: "CC", contratos: "CT", confirmacoes: "EM", controladoria: "IC", dre: "DR",
  provisao: "PV", recebimentos: "RC", online: "RO", repasses: "MR", bancos: "BC", categorias: "CA",
  anexos: "AN", lixeira: "LX", transferencias: "TR", fornecedores: "FO", inconsistencias: "IX",
};

const siglaDe = (id, label) => SIGLAS[id] || String(label || id).slice(0, 2).toUpperCase();

const itemDePagina = (n) => ({ ...n, key: n.id, page: n.id, sigla: siglaDe(n.id, n.label) });
const itemDeSecao = (s) => ({
  key: `financeiro:${s.id}`, label: s.label, page: "financeiro", finTab: s.id, sigla: siglaDe(s.id, s.label),
});

export function montarMenuLateral(navGrupos, finItens, { ehParceira = false } = {}) {
  const paginas = navGrupos.flatMap((g) => g.itens);
  if (!paginas.some((n) => n.id === "financeiro")) {
    return navGrupos.map((g) => ({ ...g, itens: g.itens.map(itemDePagina) }));
  }

  const secoes = new Map(finItens.filter((s) => !s.soParceiro || ehParceira).map((s) => [s.id, s]));
  const porId = new Map(paginas.map((n) => [n.id, n]));
  const usadas = new Set(["financeiro"]);

  const financeiros = GRUPOS_FIN.map((g) => {
    const itens = [];
    for (const ref of g.ordem) {
      if (ref.finTab && secoes.has(ref.finTab)) {
        itens.push(itemDeSecao(secoes.get(ref.finTab)));
        secoes.delete(ref.finTab);
      } else if (ref.page && porId.has(ref.page)) {
        itens.push(itemDePagina(porId.get(ref.page)));
        usadas.add(ref.page);
      }
    }
    return { id: g.id, label: g.label, itens };
  });
  // seção criada depois e ainda fora do mapa: aparece em Conferência em vez de sumir
  financeiros.find((g) => g.id === "conferencia").itens.push(...[...secoes.values()].map(itemDeSecao));

  const demais = navGrupos.map((g) => ({
    id: g.id, label: g.label, itens: g.itens.filter((n) => !usadas.has(n.id)).map(itemDePagina),
  }));
  const principal = financeiros[0];
  principal.itens = [...(demais.find((g) => g.id === "principal")?.itens || []), ...principal.itens];

  return [...financeiros, ...demais.filter((g) => g.id !== "principal")].filter((g) => g.itens.length);
}

export function itemAtivo(item, pageId, finTab) {
  return item.page === pageId && (!item.finTab || item.finTab === finTab);
}
