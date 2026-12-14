import { assertEquals } from "jsr:@std/assert@1";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chavesJaEnviadas, executarRegua, modoDaRegua } from "./reguaCobrancaDb.ts";

const HOJE = "2026-12-14";

// Banco falso: cada .from(tabela) devolve uma cadeia que aceita qualquer filtro e resolve com as linhas da tabela.
function bancoFalso(tabelas: Record<string, unknown[]>, erros: Record<string, string> = {}) {
  const consultas: string[] = [];
  const admin = {
    from(tabela: string) {
      consultas.push(tabela);
      const cadeia: Record<string, unknown> = {};
      const volta = () => cadeia;
      for (const m of ["select", "in", "gte", "lte", "not", "limit", "eq", "ilike"]) cadeia[m] = volta;
      cadeia.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(erros[tabela] ? { data: null, error: { message: erros[tabela] } } : { data: tabelas[tabela] || [], error: null }).then(ok);
      return cadeia;
    },
  };
  return { admin: admin as unknown as SupabaseClient, consultas };
}

const cob = (id: string, vencimento: string, extra: Record<string, unknown> = {}) => ({
  id, unidade_id: "lux", cliente: "Ana", cliente_email: `${id}@x.com`, valor: 150, vencimento, status: "pendente",
  invoice_url: "https://www.asaas.com/i/abc", boleto_url: null, descricao: "Day pass", reserva_id: null, ...extra,
});

function envioFalso(respostas: Record<string, { ok: boolean; ignorado?: boolean; erro?: string }> = {}) {
  const enviados: { email: string; evento: string; dados: Record<string, unknown>; copiaFinanceira?: boolean }[] = [];
  const enviar = (_admin: SupabaseClient, o: { email?: string; evento: string; dados?: Record<string, unknown>; copiaFinanceira?: boolean }) => {
    enviados.push({ email: o.email!, evento: o.evento, dados: o.dados || {}, copiaFinanceira: o.copiaFinanceira });
    return Promise.resolve(respostas[o.email!] || { ok: true });
  };
  return { enviados, enviar: enviar as unknown as typeof import("./notify/index.ts").dispatchNotificacao };
}

Deno.test("modoDaRegua: só 'ligada' envia; qualquer outra coisa simula", () => {
  assertEquals(modoDaRegua("ligada"), "ligada");
  assertEquals(modoDaRegua(" LIGADA "), "ligada");
  assertEquals(modoDaRegua("true"), "simulacao");
  assertEquals(modoDaRegua(""), "simulacao");
  assertEquals(modoDaRegua(undefined), "simulacao");
});

Deno.test("simulação conta quem receberia e não envia nada", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "2026-12-17"), cob("b", "2026-12-13"), cob("c", "2026-12-10")] });
  const { enviados, enviar } = envioFalso();
  const r = await executarRegua(admin, HOJE, { modo: "simulacao", enviar });
  assertEquals(r.modo, "simulacao");
  assertEquals(r.candidatas, 2);
  assertEquals(r.porEtapa, { "d-3": 1, "d+1": 1 });
  assertEquals(r.enviados, 0);
  assertEquals(enviados.length, 0);
});

Deno.test("ligada envia o evento certo com a chave da etapa e sem cópia para a equipe", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "2026-12-17"), cob("b", "2026-12-13")] });
  const { enviados, enviar } = envioFalso();
  const r = await executarRegua(admin, HOJE, { modo: "ligada", enviar });
  assertEquals(r.enviados, 2);
  assertEquals(enviados.map((e) => e.evento), ["boleto_lembrete", "boleto_vencido"]);
  assertEquals(enviados[0].dados.chave, "a:2026-12-17:d-3");
  assertEquals(enviados[1].dados.chave, "b:2026-12-13:d+1");
  assertEquals(enviados[1].dados.diasAtraso, 1);
  assertEquals(enviados.every((e) => e.copiaFinanceira === true), true, "equipe interna não recebe cópia de cada aviso");
});

Deno.test("não reenvia a etapa já registrada em notificacoes, mas erro anterior pode tentar de novo", async () => {
  const { admin } = bancoFalso({
    cobrancas: [cob("a", "2026-12-17"), cob("b", "2026-12-13")],
    notificacoes: [
      { status: "enviado", dados: { chave: "a:2026-12-17:d-3" } },
      { status: "erro", dados: { chave: "b:2026-12-13:d+1" } },
    ],
  });
  const { enviados, enviar } = envioFalso();
  const r = await executarRegua(admin, HOJE, { modo: "ligada", enviar });
  assertEquals(r.enviados, 1);
  assertEquals(enviados.map((e) => e.email), ["b@x.com"]);
});

Deno.test("preferência do cliente: lembrete ignorado não conta como enviado nem como erro", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "2026-12-17")] });
  const { enviar } = envioFalso({ "a@x.com": { ok: false, ignorado: true } });
  const r = await executarRegua(admin, HOJE, { modo: "ligada", enviar });
  assertEquals([r.enviados, r.ignorados, r.erros.length], [0, 1, 0]);
});

Deno.test("falha de um envio vira erro da rodada e não para os demais", async () => {
  const { admin } = bancoFalso({ cobrancas: [cob("a", "2026-12-17"), cob("b", "2026-12-13")] });
  const { enviar } = envioFalso({ "a@x.com": { ok: false, erro: "token do Microsoft 365 revogado" } });
  const r = await executarRegua(admin, HOJE, { modo: "ligada", enviar });
  assertEquals(r.enviados, 1);
  assertEquals(r.erros.length, 1);
  assertEquals(r.erros[0].includes("token do Microsoft 365 revogado"), true);
});

Deno.test("teto por rodada segura a rajada e informa o que ficou para depois", async () => {
  const lista = Array.from({ length: 7 }, (_, i) => cob(`c${i}`, "2026-12-13"));
  const { admin } = bancoFalso({ cobrancas: lista });
  const { enviados, enviar } = envioFalso();
  const r = await executarRegua(admin, HOJE, { modo: "ligada", limite: 5, enviar });
  assertEquals([r.candidatas, r.enviados, r.adiados], [7, 5, 2]);
  assertEquals(enviados.length, 5);
});

Deno.test("e-mails adicionais do cliente recebem o aviso como cópia, sem virar etapa enviada", async () => {
  const { admin } = bancoFalso({
    cobrancas: [cob("a", "2026-12-17")],
    clientes: [{ emails_adicionais: ["financeiro@empresa.com", "A@x.com"] }],
  });
  const { enviados, enviar } = envioFalso();
  const r = await executarRegua(admin, HOJE, { modo: "ligada", enviar });
  assertEquals(r.enviados, 1);
  assertEquals(r.copias, 1, "o titular (a@x.com) não recebe duas vezes");
  assertEquals(enviados.map((e) => e.email), ["a@x.com", "financeiro@empresa.com"]);
  assertEquals(enviados[1].dados.chave, "a:2026-12-17:d-3:copia");
});

Deno.test("erro ao ler as cobranças interrompe a rodada com mensagem clara", async () => {
  const { admin } = bancoFalso({}, { cobrancas: "permission denied" });
  let falhou = "";
  try { await executarRegua(admin, HOJE, { modo: "ligada", enviar: envioFalso().enviar }); } catch (e) { falhou = (e as Error).message; }
  assertEquals(falhou, "cobrancas: permission denied");
});

Deno.test("chavesJaEnviadas em lotes não perde chave e ignora status erro", async () => {
  const chaves = Array.from({ length: 95 }, (_, i) => `x${i}:2026-12-13:d+1`);
  const { admin, consultas } = bancoFalso({
    notificacoes: [{ status: "enviado", dados: { chave: "x1:2026-12-13:d+1" } }, { status: "erro", dados: { chave: "x2:2026-12-13:d+1" } }, { status: "fila", dados: null }],
  });
  const set = await chavesJaEnviadas(admin, chaves, HOJE);
  assertEquals(consultas.length, 3, "95 chaves = 3 lotes de 40");
  assertEquals(set.has("x1:2026-12-13:d+1"), true);
  assertEquals(set.has("x2:2026-12-13:d+1"), false);
});
