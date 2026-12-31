// ============================================================================
// Matriz de permissões — fonte única (P2.B).
//
// Dois eixos, os dois ligados ao que o banco faz:
//
//  1. MÓDULO × AÇÃO por papel (o que a interface mostra e permite).
//     Ações: ver, criar, editar, aprovar, excluir, exportar e financeiro
//     (executar ação financeira: baixa, estorno, emitir/cancelar cobrança).
//     Níveis, do menor ao maior:
//       ver        → só consulta
//       operar     → ver + criar + editar
//       gerir      → operar + aprovar + excluir + exportar
//       financeiro → gerir + ações financeiras
//
//  2. ENTIDADE do app_state × papel (o que o banco deve permitir; é a base da
//     migration 20261230130000_app_state_permissoes.sql, que só entra no ar com
//     aprovação). A interface usa isto para não tentar gravar o que o banco vai
//     recusar (senão o app fica repetindo a gravação e acusando erro).
//
// Nada aqui concede acesso por si: o banco continua sendo a barreira real. Esta
// matriz é a interface e a documentação dessa barreira, testada contra PERFIS.
// ============================================================================

export const ACOES = ["ver", "criar", "editar", "aprovar", "excluir", "exportar", "financeiro"];

const NIVEIS = {
  ver: ["ver"],
  operar: ["ver", "criar", "editar"],
  gerir: ["ver", "criar", "editar", "aprovar", "excluir", "exportar"],
  financeiro: ["ver", "criar", "editar", "aprovar", "excluir", "exportar", "financeiro"],
};

const MODULOS_FINANCEIROS = ["financeiro", "boletos", "cobrancas", "notafiscal", "controladoria_grupo"];

// Papel → módulo → nível. Os módulos de cada papel têm de bater com PERFIS.
export const MATRIZ = {
  franqueador: {
    dash: "ver", franqueados: "gerir", parceiros: "gerir", minha_unidade_parceira: "gerir", conversas_unidade: "operar",
    tabela_nacional: "gerir", controladoria_grupo: "ver", auditoria: "ver",
  },
  master: {
    painel_parceiro: "ver", minha_unidade_parceira: "gerir", conversas_unidade: "gerir", dash: "ver", pendencias: "gerir", equipe: "gerir", crm: "gerir",
    planos: "gerir", assinaturas: "gerir", aberturas: "gerir", unidades: "gerir", salas: "gerir", patrimonio: "gerir",
    reservas: "gerir", corresp: "gerir", impressoes: "gerir", pdv: "gerir", kds: "gerir", catalogo: "gerir", estoque: "gerir",
    clientes: "gerir", financeiro: "financeiro", controladoria_grupo: "financeiro", boletos: "financeiro", cobrancas: "financeiro",
    notafiscal: "financeiro", eventos: "gerir", auditoria: "ver",
  },
  recepcao: {
    painel_parceiro: "ver", conversas_unidade: "operar", pendencias: "operar", salas: "ver", reservas: "operar", pdv: "operar", kds: "operar",
    catalogo: "ver", estoque: "operar", crm: "operar", assinaturas: "ver", aberturas: "operar", corresp: "operar",
    impressoes: "operar", clientes: "operar",
  },
  financeiro: {
    dash: "ver", pendencias: "gerir", financeiro: "financeiro", controladoria_grupo: "financeiro", boletos: "financeiro", cobrancas: "financeiro",
    notafiscal: "financeiro", planos: "operar", assinaturas: "operar", patrimonio: "gerir", estoque: "operar", catalogo: "operar",
    clientes: "gerir", impressoes: "operar", crm: "operar",
  },
  contabilidade: { aberturas: "ver" },
  cliente: {
    conversas_unidade: "operar", cli_inicio: "ver", cli_plano: "ver", cli_abertura: "ver", cli_reservar: "operar", cli_cafeteria: "operar",
    cli_impressoes: "operar", cli_faturas: "ver", cli_docs: "ver", cli_fiscal: "ver", cli_contato: "operar", cli_notif: "operar", cli_conta: "operar",
  },
  sem_acesso: {},
};

export const modulosDoPapel = (papel) => Object.keys(MATRIZ[papel] || {});

/** O papel pode executar a ação neste módulo? */
export function podeAcao(papel, modulo, acao) {
  const nivel = MATRIZ[papel]?.[modulo];
  return Boolean(nivel && NIVEIS[nivel].includes(acao));
}

// ----------------------------------------------------------------------------
// Entidades do app_state. Quem lê e quem grava, por papel de equipe.
//   gestao  → master, financeiro (e administrador da plataforma)
//   equipe  → todo papel de equipe (master, financeiro, recepção)
// "escrita" que é menor que "leitura" = todos leem, só a gestão grava.
// ----------------------------------------------------------------------------
export const ENTIDADES = {
  // dinheiro e contratos: só a gestão lê e grava
  contratos: { leitura: "gestao", escrita: "gestao" },
  contas: { leitura: "gestao", escrita: "gestao" },
  patrimonio: { leitura: "gestao", escrita: "gestao" },
  extratoBancario: { leitura: "gestao", escrita: "gestao" }, // extrato importado para conciliação
  fornecedores: { leitura: "gestao", escrita: "gestao" }, // já protegido no banco
  // lançamentos: gestão; a recepção só os da operação (reserva, cafeteria, loja, estoque)
  lancamentos: { leitura: "gestao", escrita: "gestao", excecaoOperacao: true },
  // configuração: a equipe lê (precisa para trabalhar), só a gestão altera
  planos: { leitura: "equipe", escrita: "gestao" },
  planoContas: { leitura: "equipe", escrita: "gestao" },
  configVenda: { leitura: "equipe", escrita: "gestao" },
  cobrancaTemplate: { leitura: "equipe", escrita: "gestao" },
  notificacaoPrefs: { leitura: "equipe", escrita: "gestao" },
  metasComerciais: { leitura: "equipe", escrita: "gestao" }, // metas por unidade e ano
  funcionamento: { leitura: "equipe", escrita: "gestao" }, // dias/horários abertos e fechamentos da unidade
  // operação do dia a dia: toda a equipe
  gruposEmpresariais: { leitura: "equipe", escrita: "equipe" }, // liga clientes do mesmo grupo (sem misturar as empresas)
  salas: { leitura: "equipe", escrita: "equipe" },
  reservas: { leitura: "equipe", escrita: "equipe" },
  estoque: { leitura: "equipe", escrita: "equipe" },
  catalogo: { leitura: "equipe", escrita: "equipe" },
  pedidos: { leitura: "equipe", escrita: "equipe" },
  correspondencias: { leitura: "equipe", escrita: "equipe" },
  leads: { leitura: "equipe", escrita: "equipe" },
  crmEtapas: { leitura: "equipe", escrita: "equipe" },
  crmOrigens: { leitura: "equipe", escrita: "equipe" },
  eventos: { leitura: "equipe", escrita: "equipe" },
  recibos: { leitura: "equipe", escrita: "equipe" },
  pendenciasTrab: { leitura: "equipe", escrita: "equipe" },
};

const PAPEIS_GESTAO = new Set(["franqueador", "master", "financeiro"]);
const PAPEIS_EQUIPE = new Set(["franqueador", "master", "financeiro", "recepcao"]);

const grupoDe = (nivel) => (nivel === "gestao" ? PAPEIS_GESTAO : PAPEIS_EQUIPE);

export function podeLerEntidade(papel, entidade) {
  const e = ENTIDADES[entidade];
  return Boolean(e && grupoDe(e.leitura).has(papel));
}

/** `origem` do lançamento só importa para a exceção da operação (recepção). */
const ORIGENS_OPERACAO = new Set(["reserva", "reserva-complemento", "cafeteria", "cafeteria-cmv", "loja", "loja-cmv", "compra-estoque"]);

export function podeGravarEntidade(papel, entidade, doc) {
  const e = ENTIDADES[entidade];
  if (!e) return false;
  if (grupoDe(e.escrita).has(papel)) return true;
  return Boolean(e.excecaoOperacao && papel === "recepcao" && ORIGENS_OPERACAO.has(doc?.origem));
}

export const ENTIDADES_SO_GESTAO = Object.keys(ENTIDADES).filter((k) => ENTIDADES[k].leitura === "gestao" && k !== "lancamentos" && k !== "fornecedores");
export const ENTIDADES_ESCRITA_SO_GESTAO = Object.keys(ENTIDADES).filter((k) => ENTIDADES[k].leitura === "equipe" && ENTIDADES[k].escrita === "gestao");

export { MODULOS_FINANCEIROS };
