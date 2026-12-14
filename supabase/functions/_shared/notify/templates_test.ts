import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { renderTemplate } from "./templates.ts";

Deno.test("boleto inclui confirmação e pixel de leitura quando há rastreio", () => {
  const m = renderTemplate("boleto_nova", {
    cliente: "Cliente", valor: 120, vencimento: "2026-09-30",
    confirmUrl: "https://api.exemplo/email-rastreamento?evento=confirmar",
    openUrl: "https://api.exemplo/email-rastreamento?evento=abrir",
  });
  assertStringIncludes(m.html, "Confirmar recebimento deste e-mail");
  assertStringIncludes(m.html, "evento=confirmar");
  assertStringIncludes(m.html, "evento=abrir");
});

Deno.test("assinatura_ativa com link manda criar a senha", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Mariana", email: "m@exemplo.com", plano: "Fiscal Pro", unidade: "Luxemburgo",
    categoria: "endereco_fiscal", linkSenha: "https://auth.exemplo/verify?token=1&type=recovery",
  });
  assertEquals(m.para, "m@exemplo.com");
  assertStringIncludes(m.assunto, "Fiscal Pro");
  assertStringIncludes(m.html, "Criar minha senha");
  assertStringIncludes(m.html, "https://auth.exemplo/verify?token=1&amp;type=recovery");
  assertStringIncludes(m.html, "cartão CNPJ");
});

Deno.test("assinatura_ativa sem link manda entrar e não fala de documentos fora do endereço fiscal", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Rui", email: "r@exemplo.com", plano: "Coworking Flex", unidade: "Estoril", categoria: "coworking", linkSenha: "",
  });
  assertStringIncludes(m.html, "Entrar na área do cliente");
  assertEquals(m.html.includes("cartão CNPJ"), false);
});

Deno.test("renovacao_anual avisa data, valor e como cancelar", () => {
  const m = renderTemplate("renovacao_anual", {
    cliente: "Mariana", email: "m@exemplo.com", plano: "Fiscal Pro", unidade: "Luxemburgo", valor: 1609.2, data: "2027-09-14",
  });
  assertStringIncludes(m.assunto, "14/09/2027");
  assertStringIncludes(m.html, "R$ 1.609,20");
  assertStringIncludes(m.html, "Gerenciar meu plano");
  assertStringIncludes(m.html, "sem nenhum custo");
});

Deno.test("cancelamento_confirmado: arrependimento com reembolso e endereço fiscal com prazo de retirada", () => {
  const arrep = renderTemplate("cancelamento_confirmado", {
    cliente: "Rui", email: "r@exemplo.com", plano: "Fiscal Pro", tipo: "arrependimento", cancelaEm: "2026-09-20",
    reembolso: "automatico", requerAcerto: false, categoria: "endereco_fiscal",
  });
  assertStringIncludes(arrep.html, "devolução integral");
  assertStringIncludes(arrep.html, "30 dias");
  const aviso = renderTemplate("cancelamento_confirmado", {
    cliente: "Rui", email: "r@exemplo.com", plano: "Coworking", tipo: "aviso_previo", cancelaEm: "2026-10-31",
    reembolso: "nenhum", requerAcerto: true, categoria: "coworking",
  });
  assertStringIncludes(aviso.html, "31/10/2026");
  assertStringIncludes(aviso.html, "acerto");
  assertEquals(aviso.html.includes("Receita Federal"), false);
});

Deno.test("documentos_aprovados e documentos_reprovados", () => {
  const ok = renderTemplate("documentos_aprovados", { cliente: "Ana", email: "a@exemplo.com", plano: "Fiscal Pro" });
  assertStringIncludes(ok.assunto, "aprovados");
  const nao = renderTemplate("documentos_reprovados", {
    cliente: "Ana", email: "a@exemplo.com", plano: "Fiscal Pro", parecer: "Atividade <industrial>", reembolso: "manual",
  });
  assertStringIncludes(nao.html, "Atividade &lt;industrial&gt;");
  assertStringIncludes(nao.html, "equipe");
});

Deno.test("convite_acesso explica o app, leva a criar a senha e escapa o nome", () => {
  const m = renderTemplate("convite_acesso", {
    cliente: "Mendes <b>Advocacia</b>", email: "contato@mendes.com.br", unidade: "Luxemburgo",
    linkSenha: "https://auth.exemplo/verify?token=1&type=recovery&redirect_to=https://app/?acesso=novo",
  });
  assertEquals(m.para, "contato@mendes.com.br");
  assertStringIncludes(m.assunto, "acesso ao app");
  assertStringIncludes(m.html, "Criar minha senha");
  assertStringIncludes(m.html, "token=1&amp;type=recovery");
  for (const item of ["Seu plano", "Faturas", "Reservas", "Correspondências", "Esqueci minha senha"]) assertStringIncludes(m.html, item);
  assertEquals(m.html.includes("<b>Advocacia</b>"), false);
  assertStringIncludes(m.html, "Mendes &lt;b&gt;Advocacia&lt;/b&gt;");
  const semLink = renderTemplate("convite_acesso", { cliente: "Ana", email: "a@x.com", linkSenha: "" });
  assertStringIncludes(semLink.html, "Entrar no app");
});

Deno.test("aviso_equipe lista as linhas escapadas", () => {
  const m = renderTemplate("aviso_equipe", { email: "equipe@x.com", assunto: "Cancelamento", linhas: ["Cliente: <b>Rui</b>", "Plano: Pro"] });
  assertEquals(m.assunto, "[CafeWorking] Cancelamento");
  assertStringIncludes(m.html, "Cliente: &lt;b&gt;Rui&lt;/b&gt;");
});

Deno.test("aviso_parceiro: linhas escapadas e rodapé de parceiro (sem preferências do cliente)", () => {
  const m = renderTemplate("aviso_parceiro", {
    email: "parceiro@x.com", assunto: "Novo contrato: Fiscal", linhas: ["Cliente: <b>Rui</b>"], link: "https://app.cafeworking.com.br/?p=assinaturas",
  });
  assertEquals(m.assunto, "[CafeWorking · Parceiros] Novo contrato: Fiscal");
  assertStringIncludes(m.html, "Cliente: &lt;b&gt;Rui&lt;/b&gt;");
  assertStringIncludes(m.html, "parceiro credenciado");
  assertEquals(m.html.includes("é cliente do CafeWorking"), false);
  assertStringIncludes(m.texto, "?p=assinaturas");
  // os demais seguem com o rodapé do cliente
  assertStringIncludes(renderTemplate("aviso_equipe", { email: "e@x.com", assunto: "A", linhas: [] }).html, "é cliente do CafeWorking");
});

Deno.test("assinatura_ativa não deixa o nome digitado virar HTML", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "<img src=x onerror=alert(1)>", email: "x@exemplo.com", plano: "Fiscal", unidade: "Lux", categoria: null, linkSenha: "",
  });
  assertEquals(m.html.includes("<img src=x"), false);
  assertStringIncludes(m.html, "&lt;img");
});

Deno.test("assinatura_ativa com abertura e certificado explica os próximos passos", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Ana", email: "a@exemplo.com", plano: "Fiscal Pro + Certificado", unidade: "Luxemburgo",
    categoria: "endereco_fiscal", linkSenha: "", abertura: true, certificado: true,
  });
  assertStringIncludes(m.html, "Abertura da empresa");
  assertStringIncludes(m.html, "pagas à parte");
  assertStringIncludes(m.html, "e-CNPJ A1");
  assertStringIncludes(m.html, "futuros sócios");
});

Deno.test("links dos e-mails levam a telas que existem no app", () => {
  const cob = renderTemplate("boleto_lembrete", { cliente: "Ana", email: "a@x.com", valor: 10, vencimento: "2026-10-01" });
  assertStringIncludes(cob.html, "/?p=faturas");
  assertStringIncludes(cob.html, "/?p=notificacoes");
  for (const velho of ["/faturas\"", "/reservas\"", "/preferencias", "/descadastro", "/documentos\""]) {
    assertEquals(cob.html.includes(velho), false, velho);
  }
  assertStringIncludes(renderTemplate("reserva", { cliente: "Ana", email: "a@x.com", sala: "Reunião" }).html, "/?p=reservas");
  assertStringIncludes(renderTemplate("correspondencia", { cliente: "Ana", email: "a@x.com" }).html, "/?p=correspondencias");
  assertStringIncludes(renderTemplate("documentos_aprovados", { cliente: "Ana", email: "a@x.com", plano: "Fiscal" }).html, "/?p=fiscal");
});

Deno.test("régua: lembrete diz quando vence e leva o botão de pagar", () => {
  const base = { cliente: "Ana", email: "a@x.com", valor: 150, vencimento: "2026-12-17", invoiceUrl: "https://www.asaas.com/i/abc" };
  const tres = renderTemplate("boleto_lembrete", { ...base, diasParaVencer: 3 });
  assertStringIncludes(tres.html, "vence em 3 dias");
  assertStringIncludes(tres.html, "Pagar agora");
  assertStringIncludes(tres.html, "https://www.asaas.com/i/abc");
  const hoje = renderTemplate("boleto_lembrete", { ...base, diasParaVencer: 0 });
  assertStringIncludes(hoje.html, "vence hoje");
  assertStringIncludes(hoje.assunto, "vence hoje");
  assertStringIncludes(renderTemplate("boleto_lembrete", { ...base, diasParaVencer: 1 }).html, "vence amanhã");
  // sem os dados da régua continua igual ao lembrete antigo
  const antigo = renderTemplate("boleto_lembrete", { cliente: "Ana", email: "a@x.com", valor: 10, vencimento: "2026-10-01" });
  assertStringIncludes(antigo.html, "Ver minhas faturas");
});

Deno.test("régua: aviso de atraso sobe o tom com os dias", () => {
  const base = { cliente: "Ana", email: "a@x.com", valor: 150, vencimento: "2026-12-07", invoiceUrl: "https://www.asaas.com/i/abc" };
  const d1 = renderTemplate("boleto_vencido", { ...base, diasAtraso: 1 });
  assertStringIncludes(d1.html, "1 dia em atraso");
  assertEquals(d1.html.includes("multa"), false, "no 1º dia ainda não fala de encargos");
  const d7 = renderTemplate("boleto_vencido", { ...base, diasAtraso: 7 });
  assertStringIncludes(d7.html, "7 dias em atraso");
  assertStringIncludes(d7.html, "multa de 2% e juros de 1% ao mês");
  assertEquals(d7.html.includes("Podemos ajudar"), false);
  const d15 = renderTemplate("boleto_vencido", { ...base, diasAtraso: 15 });
  assertStringIncludes(d15.assunto, "há 15 dias");
  assertStringIncludes(d15.html, "Podemos ajudar a regularizar");
  assertStringIncludes(d15.html, "Pagar agora");
  // sem os dados da régua continua o aviso simples
  const antigo = renderTemplate("boleto_vencido", { cliente: "Ana", email: "a@x.com", valor: 10, vencimento: "2026-10-01" });
  assertStringIncludes(antigo.html, "Se já pagou, desconsidere");
});

Deno.test("régua: descrição digitada não vira HTML no lembrete nem no aviso de atraso", () => {
  const l = renderTemplate("boleto_lembrete", { cliente: "Ana", valor: 1, vencimento: "2026-12-17", diasParaVencer: 3, descricao: "<script>x</script>" });
  const v = renderTemplate("boleto_vencido", { cliente: "Ana", valor: 1, vencimento: "2026-12-07", diasAtraso: 7, descricao: "<script>x</script>" });
  assertEquals(l.html.includes("<script>"), false);
  assertEquals(v.html.includes("<script>"), false);
});

Deno.test("correspondencia escapa remetente digitado pela equipe e não usa emoji", () => {
  const m = renderTemplate("correspondencia", { cliente: "Ana", email: "a@x.com", remetente: "<script>x</script>", tipo: "Carta" });
  assertEquals(m.html.includes("<script>"), false);
  assertStringIncludes(m.html, "&lt;script&gt;");
  assertEquals(/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(m.html + m.assunto), false);
});

Deno.test("documentos_aprovados aponta para a aba Endereço fiscal", () => {
  const m = renderTemplate("documentos_aprovados", { cliente: "Ana", email: "a@x.com", plano: "Fiscal Pro" });
  assertStringIncludes(m.html, "Endereço fiscal");
  assertStringIncludes(m.html, "Ver documentos do imóvel");
});

Deno.test("assinatura_ativa da abertura avulsa não pede cartão CNPJ", () => {
  const m = renderTemplate("assinatura_ativa", {
    cliente: "Ana", email: "a@exemplo.com", plano: "Abertura de empresa", unidade: "Luxemburgo",
    categoria: "abertura_empresa", linkSenha: "", abertura: true, certificado: false,
  });
  assertStringIncludes(m.html, "Abertura da empresa");
  assertEquals(m.html.includes("cartão CNPJ"), false);
  assertEquals(m.html.includes("e-CNPJ"), false);
});

Deno.test("abertura_preencher leva à tela de abertura e fala do IPTU conforme o endereço", () => {
  const unidade = renderTemplate("abertura_preencher", { cliente: "Ana", email: "a@x.com", plano: "Fiscal Pro", unidade: "Luxemburgo", usaEnderecoUnidade: true });
  assertStringIncludes(unidade.assunto, "abrir sua empresa");
  assertStringIncludes(unidade.html, "/?p=abertura");
  assertStringIncludes(unidade.html, "já enviamos o IPTU");
  const propria = renderTemplate("abertura_preencher", { cliente: "Ana", email: "a@x.com", plano: "Abertura de empresa", usaEnderecoUnidade: false });
  assertStringIncludes(propria.html, "com o IPTU do imóvel");
  assertEquals(propria.html.includes("já enviamos o IPTU"), false);
});

Deno.test("reserva_cancelada: horas devolvidas, estorno e nome escapado", () => {
  const m = renderTemplate("reserva_cancelada", {
    cliente: "Ana <b>O'Neil</b>", email: "a@x.com", sala: "Reunião 1", quando: "sexta, 19/09/2026, das 10:00 às 12:00",
    horasDevolvidas: 2, estorno: "automatico",
  });
  assertStringIncludes(m.assunto, "Reserva cancelada");
  assertStringIncludes(m.html, "Ana &lt;b&gt;O&#39;Neil&lt;/b&gt;");
  assertStringIncludes(m.html, "As 2 horas do seu plano");
  assertStringIncludes(m.html, "mesma forma de pagamento");
  assertStringIncludes(m.html, "/?p=reservas");
  const manual = renderTemplate("reserva_cancelada", { cliente: "Rui", email: "r@x.com", sala: "Sala", horasDevolvidas: 0, estorno: "manual" });
  assertStringIncludes(manual.html, "combinar a devolução");
  assertEquals(manual.html.includes("do seu plano"), false);
  const semPagamento = renderTemplate("reserva_cancelada", { cliente: "Rui", email: "r@x.com", sala: "Sala", estorno: "nao_se_aplica" });
  assertEquals(semPagamento.html.includes("valor pago"), false);
});

Deno.test("abertura_pendencia escapa o texto da contabilidade e abertura_concluida mostra o CNPJ", () => {
  const p = renderTemplate("abertura_pendencia", { cliente: "Ana", email: "a@x.com", pendencia: "RG <ilegível>" });
  assertStringIncludes(p.html, "RG &lt;ilegível&gt;");
  assertStringIncludes(p.html, "/?p=abertura");
  const c = renderTemplate("abertura_concluida", { cliente: "Ana", email: "a@x.com", razaoSocial: "Alfa & Beta LTDA", cnpj: "11.222.333/0001-81" });
  assertStringIncludes(c.assunto, "Alfa & Beta LTDA");
  assertStringIncludes(c.html, "Alfa &amp; Beta LTDA");
  assertStringIncludes(c.html, "11.222.333/0001-81");
  assertStringIncludes(c.html, "Ver minha empresa");
});
