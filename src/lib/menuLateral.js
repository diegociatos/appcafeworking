// ============================================================================
// Menu lateral da equipe — regras puras.
//
// Recebe os grupos antigos do menu (já filtrados por permissão) e as seções do
// Financeiro (FIN_GRUPOS) e devolve a navegação nos 9 grupos da reestruturação:
// Painel Executivo, Clientes e Contratos, Comercial, Operação, Financeiro,
// Cafeteria, Administrativo, Configurações (mais "Visualização" para a prévia
// do portal do cliente).
//
// Só navegação: nada aqui concede acesso. Tela que o perfil não pode ver não
// chega até aqui; tela que ainda não existe (metas, permissões, fechamento de
// caixa) simplesmente não aparece. Tela que existe e não está no mapa cai em
// Administrativo (página) ou no fim do Financeiro (aba), em vez de sumir.
// Os ids de tela e de aba continuam os mesmos: links e atalhos antigos valem.
// ============================================================================

import { SO_PELA_CENTRAL, ehTelaDaCentral } from "./cobrancaCentral.js";

const tab = (id) => ({ finTab: id });
const pag = (id) => ({ page: id });

export const GRUPOS_MENU = [
  { id: "principal", label: "", ordem: [pag("painel_parceiro"), pag("dash"), pag("pendencias")] },
  { id: "clientes", label: "Clientes e Contratos", ordem: [pag("clientes"), tab("contratos"), pag("assinaturas"), pag("conversas_unidade")] },
  { id: "comercial", label: "Comercial", ordem: [pag("crm"), pag("planos"), pag("aberturas")] },
  { id: "operacao", label: "Operação", ordem: [pag("salas"), pag("reservas"), pag("corresp"), pag("impressoes"), pag("eventos")] },
  { id: "financeiro", label: "Financeiro", ordem: [
    pag("controladoria_grupo"), tab("visao"), tab("controladoria"), tab("receber"), tab("faturamento"), pag("notafiscal"),
    tab("inadimplencia"), tab("central"), pag("boletos"), pag("cobrancas"), tab("online"),
    tab("pagar"), tab("extrato"), tab("transferencias"), tab("conciliacao"), tab("inconsistencias"),
    tab("dre"), tab("provisao"), tab("recebimentos"), tab("repasses"),
  ] },
  { id: "cafeteria", label: "Cafeteria", ordem: [pag("pdv"), pag("kds"), pag("catalogo"), pag("estoque")] },
  { id: "administrativo", label: "Administrativo", ordem: [
    pag("franqueados"), pag("parceiros"), pag("tabela_nacional"), pag("minha_unidade_parceira"), pag("unidades"), pag("equipe"),
    tab("fornecedores"), tab("bancos"), tab("categorias"), pag("patrimonio"), pag("auditoria"), tab("anexos"),
  ] },
  { id: "configuracoes", label: "Configurações", ordem: [tab("confirmacoes"), tab("lixeira")] },
  { id: "preview", label: "Visualização", ordem: [pag("area")] },
];

// Nomes do menu novo (Cada Palavra Maiúscula; conectivos em minúsculo).
const ROTULOS_PAGINA = {
  dash: "Painel Executivo",
  pendencias: "Central de Pendências",
  assinaturas: "Assinaturas do Site",
};
const ROTULOS_SECAO = {
  confirmacoes: "Notificações e Comunicações",
  conciliacao: "Conciliação Bancária",
  extrato: "Fluxo de Caixa",
  central: "Central de Cobranças",
};

const siglaDe = (label) => String(label || "").slice(0, 2).toUpperCase();

const itemDePagina = (n) => {
  const label = ROTULOS_PAGINA[n.id] || n.label;
  return { ...n, label, key: n.id, page: n.id, sigla: siglaDe(label) };
};
const itemDeSecao = (s) => {
  const label = ROTULOS_SECAO[s.id] || s.label;
  return { key: `financeiro:${s.id}`, label, page: "financeiro", finTab: s.id, icon: s.icon, sigla: siglaDe(label) };
};

export function montarMenuLateral(navGrupos, finItens, { ehParceira = false } = {}) {
  const paginas = navGrupos.flatMap((g) => g.itens);
  const porId = new Map(paginas.map((n) => [n.id, n]));
  const temFinanceiro = porId.has("financeiro");
  const secoes = new Map(temFinanceiro ? finItens.filter((s) => !s.soParceiro || ehParceira).map((s) => [s.id, s]) : []);
  const colocadas = new Set(["financeiro"]); // a tela "Financeiro" vira as seções dele
  // Com a Central de Cobranças no menu, Boletos, Cartão/PIX, Inadimplência e Recebimentos
  // Online viram abas dela (BarraCobranca) e saem da lista. Sem a Central, continuam soltas.
  if (secoes.has("central")) {
    SO_PELA_CENTRAL.abas.forEach((id) => secoes.delete(id));
    SO_PELA_CENTRAL.paginas.forEach((id) => colocadas.add(id));
  }

  const grupos = GRUPOS_MENU.map((g) => {
    const itens = [];
    for (const ref of g.ordem) {
      if (ref.finTab && secoes.has(ref.finTab)) {
        itens.push(itemDeSecao(secoes.get(ref.finTab)));
        secoes.delete(ref.finTab);
      } else if (ref.page && porId.has(ref.page) && !colocadas.has(ref.page)) {
        itens.push(itemDePagina(porId.get(ref.page)));
        colocadas.add(ref.page);
      }
    }
    return { id: g.id, label: g.label, itens };
  });

  // O que existe e ficou fora do mapa não some.
  const grupo = (id) => grupos.find((g) => g.id === id);
  grupo("financeiro").itens.push(...[...secoes.values()].map(itemDeSecao));
  grupo("administrativo").itens.push(...paginas.filter((n) => !colocadas.has(n.id)).map(itemDePagina));

  return grupos.filter((g) => g.itens.length);
}

export function itemAtivo(item, pageId, finTab) {
  // Boletos, Cartão/PIX, Inadimplência e Recebimentos Online vivem dentro da Central de Cobranças.
  if (item.page === "financeiro" && item.finTab === "central" && ehTelaDaCentral(pageId, finTab)) return true;
  return item.page === pageId && (!item.finTab || item.finTab === finTab);
}
