// ============================================================================
// auditoriaView.js — leitura humana da trilha de auditoria (audit_logs).
// Traduz ações, módulos e detalhes técnicos, filtra e exporta. Puro e sem
// React (tests/auditoriaView.test.js). Nunca altera nem apaga registro.
// ============================================================================

export const ACOES_ROTULO = {
  "reserva.criada": "Reserva criada",
  "reserva.cancelada_equipe": "Reserva cancelada pela equipe",
  "usuario.excluido": "Usuário da equipe excluído",
  "nfse.emitida": "Nota fiscal emitida",
  "cliente.acesso_enviado": "Acesso enviado ao cliente",
  "cliente.acesso_falhou": "Falha ao enviar acesso ao cliente",
  "cliente.coacesso_falhou": "Falha ao enviar co-acesso",
  "credito.lancado": "Crédito lançado ou ajustado",
  "impressao.enviada": "Impressão enviada",
  "impressao.concluida": "Impressão concluída",
  "abertura.criada": "Abertura de empresa criada",
  "abertura.enviada": "Abertura de empresa enviada",
  "abertura.status": "Abertura de empresa: mudança de etapa",
  "abertura.documento_enviado": "Abertura de empresa: documento enviado",
  "abertura.documento_removido": "Abertura de empresa: documento removido",
  "abertura.correcao_pedida": "Abertura de empresa: correção pedida",
  "email_ms365.conectado": "E-mail Microsoft 365 conectado",
  "email_ms365.conexao_iniciada": "E-mail Microsoft 365: conexão iniciada",
  "email_ms365.teste": "E-mail Microsoft 365: teste de envio",
  "email_ms365.ativar": "E-mail Microsoft 365 ativado",
  "impressora.cadastrada": "Impressora cadastrada",
  "impressora.alterada": "Impressora alterada",
  "impressora.token_renovado": "Token da impressora renovado",
  "lancamento.criado": "Lançamento financeiro criado",
  "lancamento.alterado": "Lançamento financeiro alterado",
  "lancamento.enviado_lixeira": "Lançamento enviado para a lixeira",
  "lancamento.restaurado": "Lançamento restaurado da lixeira",
  "lancamento.excluido_definitivo": "Lançamento excluído definitivamente",
  "contrato.criado": "Contrato criado",
  "contrato.alterado": "Contrato alterado",
  "contrato.excluido_definitivo": "Contrato excluído definitivamente",
  "plano.criado": "Plano criado",
  "plano.alterado": "Plano alterado",
  "plano.excluido_definitivo": "Plano excluído definitivamente",
  "conta_bancaria.criado": "Conta bancária criada",
  "conta_bancaria.alterado": "Conta bancária alterada",
  "conta_bancaria.excluido_definitivo": "Conta bancária excluída definitivamente",
};

// Nome dos campos do app (lançamento, contrato, plano, conta) nos pares "antes → depois".
export const CAMPOS_ROTULO = {
  tipo: "Tipo", valor: "Valor", status: "Situação", data: "Data", dataVencimento: "Vencimento", dataPagamento: "Pagamento",
  dataCompetencia: "Competência", categoria: "Categoria", subcategoria: "Subcategoria", descricao: "Descrição", contaId: "Conta",
  clienteId: "Cliente", clienteNome: "Cliente", contratoId: "Contrato", fornecedorId: "Fornecedor", boletoId: "Boleto",
  conciliadoCom: "Conciliado com", conciliadoEm: "Conciliado em", excluido: "Na lixeira", motivo: "Motivo",
  valorMensal: "Valor mensal", meses: "Meses", periodicidade: "Periodicidade", plano: "Plano", planoId: "Plano", cliente: "Cliente",
  dataInicio: "Início", dataFim: "Fim", diaVencimento: "Dia do vencimento", renovadoEm: "Renovado em", bankAccountId: "Conta de recebimento",
  itens: "Itens do contrato", nome: "Nome", preco: "Preço", ativo: "Ativo", recorrencia: "Recorrência", venderNoSite: "Vender no site",
  sobConsulta: "Sob consulta", banco: "Banco", saldo: "Saldo", nome_anterior: "Nome anterior", ativo_anterior: "Estava ativa",
};

export const ENTIDADES_ROTULO = {
  nota_fiscal: "Nota Fiscal", cliente: "Cliente", reserva: "Reserva", usuario: "Usuário", impressao_job: "Impressão",
  plano: "Plano", conta_bancaria: "Conta Bancária", impressora: "Impressora",
  abertura: "Abertura de Empresa", integracao: "Integração", contrato: "Contrato", lancamento: "Lançamento", boleto: "Boleto",
};

const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Rótulo da ação; desconhecida vira texto legível ("a.b_c" → "A: b c"), nunca o código cru. */
export function rotuloAcao(acao) {
  if (!acao) return "Ação não informada";
  if (ACOES_ROTULO[acao]) return ACOES_ROTULO[acao];
  const [modulo, resto] = String(acao).split(".");
  return resto ? `${maiuscula(modulo.replace(/_/g, " "))}: ${resto.replace(/_/g, " ")}` : maiuscula(modulo.replace(/_/g, " "));
}

export function rotuloEntidade(entidade) {
  if (!entidade) return "Outros";
  return ENTIDADES_ROTULO[entidade] || maiuscula(String(entidade).replace(/_/g, " "));
}

const CHAVES = {
  cliente_nome: "Cliente", cliente_email: "E-mail do cliente", email: "E-mail", tomador: "Tomador", tomador_documento: "Documento do tomador",
  numero: "Número", valor: "Valor", origem: "Origem", status: "Situação", emissor: "Emissor", ambiente: "Ambiente", motivo: "Motivo",
  texto: "Texto", nome: "Nome", role: "Papel", folhas: "Folhas", copias: "Cópias", duplex: "Frente e verso", documento_nome: "Documento",
  competencia: "Competência", por: "Por", quantidade: "Quantidade", saldo_apos: "Saldo depois", tipo: "Tipo", erro: "Erro",
  conta_email: "Conta de e-mail", lado: "Lado", categoria: "Categoria", estorno: "Estorno", horas_devolvidas: "Horas devolvidas",
  status_anterior: "Situação anterior", paga: "Paga", lancamento: "Lançamento", ok: "Deu certo", para: "Para", de: "De", reenvio: "Reenvio",
  start_at: "Início", end_at: "Fim", ja_entrou: "Já entrou", usuario_criado: "Usuário criado", vinculo_criado: "Vínculo criado",
  removidoLogin: "Login removido", usa_endereco_unidade: "Usa endereço da unidade", desconto_sala_pct: "Desconto na sala (%)",
};
const VALORES = {
  asaas_webhook: "Cobrança paga no Asaas", "asaas-webhook": "Cobrança paga no Asaas", recepcao: "Recepção", site: "Site do coworking", app: "App do cliente",
  producao: "Produção", homologacao: "Homologação", nacional: "Portal nacional", autorizada: "Autorizada", cancelada: "Cancelada",
  confirmada: "Confirmada", nao_se_aplica: "Não se aplica", removido: "Removido", ajuste_manual: "Ajuste manual", sala_reuniao: "Sala de reunião",
  em_analise: "Em análise", em_registro: "Em registro", contabilidade: "Contabilidade", cliente: "Cliente", staff: "Equipe",
  cartao_cnpj: "Cartão CNPJ", socio_residencia: "Comprovante de residência do sócio",
};
// Campos que são só identificadores internos: escondidos (a menos que um resolvedor dê o nome).
const IDS_INTERNOS = /(^id$|_id$|^id_|Id$|^serie_dps$|^numero_dps$|^rps_numero$|^devolucoes$|^base$|^credito$)/;

const fmtDataHora = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
};

function valorLegivel(chave, v) {
  if (v === null || v === undefined) return "—";
  if (v === true) return "Sim";
  if (v === false) return "Não";
  if (/^(valor|saldo_apos|valorMensal|preco|saldo)$/.test(chave) && Number.isFinite(Number(v))) return `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
  if (/_at$/.test(chave)) return fmtDataHora(v);
  if (typeof v === "string" && VALORES[v]) return VALORES[v];
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/**
 * Detalhe do registro em linhas { rotulo, valor }, sem ids técnicos.
 * resolvedores: { sala_id: (id) => nome, cobranca_id: ... } devolve o nome legível de um id; sem nome, o id some.
 * Pares antes/depois (de/para) saem juntos, na ordem em que aparecem.
 */
export function detalheLegivel(detalhe, resolvedores = {}) {
  if (!detalhe || typeof detalhe !== "object" || Array.isArray(detalhe)) return [];
  const linhas = [];
  // Campo que mudou aparece só como "antes → depois" (não repete o valor atual numa linha solta).
  const mudou = new Set((Array.isArray(detalhe.mudancas) ? detalhe.mudancas : []).map((m) => (m && m.campo ? (CAMPOS_ROTULO[m.campo] || maiuscula(String(m.campo).replace(/_/g, " "))) : null)));
  for (const [k, v] of Object.entries(detalhe)) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    if (k !== "mudancas" && mudou.has(CHAVES[k] || maiuscula(k.replace(/_/g, " ")))) continue;
    if (k === "mudancas" && Array.isArray(v)) {
      // Alteração de dado: uma linha por campo, "antes → depois".
      for (const m of v) {
        if (!m || !m.campo) continue;
        linhas.push({ rotulo: CAMPOS_ROTULO[m.campo] || maiuscula(String(m.campo).replace(/_/g, " ")), valor: `${valorLegivel(m.campo, m.antes)} → ${valorLegivel(m.campo, m.depois)}` });
      }
      continue;
    }
    if (k === "resumo" || k === "registro_id") continue;
    if (resolvedores[k]) {
      const nome = resolvedores[k](v);
      if (nome) linhas.push({ rotulo: CHAVES[k] || maiuscula(k.replace(/_id$/, "").replace(/_/g, " ")), valor: nome });
      continue;
    }
    if (IDS_INTERNOS.test(k) && !CHAVES[k]) continue;
    linhas.push({ rotulo: CHAVES[k] || maiuscula(k.replace(/_/g, " ")), valor: valorLegivel(k, v) });
  }
  return linhas;
}

/** Texto de uma linha só, para a lista (cliente · valor · número). */
export function resumoLinha(detalhe) {
  const d = detalhe && typeof detalhe === "object" ? detalhe : {};
  const partes = [];
  const quem = d.cliente_nome || d.tomador || d.nome || d.email || d.cliente_email || d.documento_nome;
  if (d.resumo && d.resumo !== quem) partes.push(d.resumo);
  if (quem) partes.push(quem);
  if (d.numero) partes.push(`nº ${d.numero}`);
  if (d.valor != null && Number.isFinite(Number(d.valor))) partes.push(valorLegivel("valor", d.valor));
  if (d.de && d.para) partes.push(`${VALORES[d.de] || d.de} → ${VALORES[d.para] || d.para}`);
  if (d.motivo) partes.push(d.motivo);
  if (d.erro) partes.push(String(d.erro).slice(0, 90));
  return partes.join(" · ");
}

const dia = (iso) => String(iso || "").slice(0, 10);
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Filtra por ação, módulo (entidade), usuário (ator), período (AAAA-MM-DD, em UTC como gravado) e texto livre. */
export function filtrarLogs(logs = [], { acao = "", entidade = "", ator = "", de = "", ate = "", busca = "" } = {}) {
  const q = semAcento(busca).trim();
  return logs.filter((l) => {
    if (acao && l.acao !== acao) return false;
    if (entidade && (l.entidade || "") !== entidade) return false;
    if (ator && (l.ator_email || "sistema") !== ator) return false;
    const d = dia(l.created_at);
    if (de && d < de) return false;
    if (ate && d > ate) return false;
    if (q) {
      const palheiro = semAcento(`${rotuloAcao(l.acao)} ${rotuloEntidade(l.entidade)} ${l.ator_email || ""} ${resumoLinha(l.detalhe)} ${detalheLegivel(l.detalhe).map((x) => x.valor).join(" ")}`);
      if (!palheiro.includes(q)) return false;
    }
    return true;
  });
}

/** Opções para os filtros, com contagem, da mais frequente para a menos. */
export function opcoesDeFiltro(logs = []) {
  const conta = (fn) => { const m = new Map(); for (const l of logs) { const k = fn(l); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  return {
    acoes: conta((l) => l.acao).map(([valor, n]) => ({ valor, n, rotulo: rotuloAcao(valor) })),
    entidades: conta((l) => l.entidade || "").map(([valor, n]) => ({ valor, n, rotulo: rotuloEntidade(valor) })),
    atores: conta((l) => l.ator_email || "sistema").map(([valor, n]) => ({ valor, n, rotulo: valor === "sistema" ? "Sistema (automático)" : valor })),
  };
}

/** CSV (UTF-8 com BOM, separador ;) com data, ação, módulo, usuário e o detalhe em texto. */
export function auditoriaCSV(logs = []) {
  const esc = (v) => { const s = String(v ?? ""); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = [["Data e Hora", "Ação", "Módulo", "Usuário", "Resumo", "Detalhe"].join(";")];
  for (const l of logs) {
    const det = detalheLegivel(l.detalhe).map((x) => `${x.rotulo}: ${x.valor}`).join(" | ");
    linhas.push([fmtDataHora(l.created_at), rotuloAcao(l.acao), rotuloEntidade(l.entidade), l.ator_email || "Sistema", resumoLinha(l.detalhe), det].map(esc).join(";"));
  }
  return `\uFEFF${linhas.join("\r\n")}`;
}
