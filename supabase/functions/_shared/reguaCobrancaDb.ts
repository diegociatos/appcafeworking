// ============================================================================
// Régua de cobrança — lê as cobranças, decide (reguaCobranca.ts) e envia.
//
// Chamada pela rotina-diaria (8h de Brasília). Idempotente: rodar duas vezes no
// mesmo dia não repete e-mail (a chave de cada etapa fica em notificacoes.dados).
//
// MODO (secret REGUA_COBRANCA):
//   "ligada"  → envia de verdade
//   qualquer outro valor (ou ausente) → SIMULAÇÃO: só conta e devolve quem
//   receberia, sem mandar nada. É o padrão, para a régua nunca disparar sozinha
//   no primeiro deploy.
//
// Cópias: o aviso vai para o e-mail da cobrança e para os e-mails adicionais
// cadastrados no cliente, mas NÃO para a equipe interna (uma cobrança por dia
// vira dezenas de e-mails; o resumo da rodada já chega à equipe quando há erro).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { dispatchNotificacao } from "./notify/index.ts";
import { normalizarCopias } from "./notify/contatosFinanceiros.ts";
import {
  avisosDaRegua, type AvisoRegua, type CobrancaRegua, dadosDoAviso, janelaDaRegua, resumoDosAvisos,
} from "./reguaCobranca.ts";

/** Teto de avisos por rodada: segura a rotina dentro do tempo da função e evita rajada. */
export const MAX_AVISOS_POR_RODADA = 120;

const EVENTOS_REGUA = ["boleto_lembrete", "boleto_vencido"];
const POR_LOTE = 40;

export type ModoRegua = "ligada" | "simulacao";

export function modoDaRegua(valor: string | undefined = Deno.env.get("REGUA_COBRANCA")): ModoRegua {
  return String(valor || "").trim().toLowerCase() === "ligada" ? "ligada" : "simulacao";
}

export interface ResultadoRegua {
  modo: ModoRegua;
  candidatas: number;
  porEtapa: Record<string, number>;
  enviados: number;
  copias: number;
  ignorados: number;
  adiados: number;
  erros: string[];
}

type Enviar = typeof dispatchNotificacao;

/** Chaves de etapa já registradas em `notificacoes` (envio com erro não conta: pode tentar de novo). */
export async function chavesJaEnviadas(admin: SupabaseClient, chaves: string[], hoje: string): Promise<Set<string>> {
  const enviadas = new Set<string>();
  const desde = new Date(new Date(`${hoje}T12:00:00Z`).getTime() - 60 * 86_400_000).toISOString();
  for (let i = 0; i < chaves.length; i += POR_LOTE) {
    const lote = chaves.slice(i, i + POR_LOTE);
    const { data, error } = await admin.from("notificacoes").select("status, dados")
      .in("evento", EVENTOS_REGUA).gte("created_at", desde).in("dados->>chave", lote);
    if (error) throw new Error(`notificacoes: ${error.message}`);
    for (const n of data || []) {
      const chave = (n.dados as { chave?: string } | null)?.chave;
      if (chave && n.status !== "erro") enviadas.add(chave);
    }
  }
  return enviadas;
}

/** E-mails adicionais do cliente (financeiro, sócio) que também recebem a cobrança. */
async function adicionaisDoCliente(admin: SupabaseClient, unidadeId: string, email: string): Promise<string[]> {
  try {
    const exato = email.trim().replace(/[\\%_]/g, "\\$&");
    const { data, error } = await admin.from("clientes").select("emails_adicionais")
      .eq("unidade_id", unidadeId).ilike("email", exato).limit(2);
    // ambiguidade (2 cadastros com o mesmo e-mail) não expande destinatários
    if (error || data?.length !== 1) return [];
    return normalizarCopias(email, data[0].emails_adicionais);
  } catch {
    return [];
  }
}

export async function executarRegua(
  admin: SupabaseClient,
  hoje: string,
  opts: { modo?: ModoRegua; limite?: number; enviar?: Enviar } = {},
): Promise<ResultadoRegua> {
  const modo = opts.modo ?? modoDaRegua();
  const limite = opts.limite ?? MAX_AVISOS_POR_RODADA;
  const enviar = opts.enviar ?? dispatchNotificacao;
  const resultado: ResultadoRegua = { modo, candidatas: 0, porEtapa: {}, enviados: 0, copias: 0, ignorados: 0, adiados: 0, erros: [] };

  const { de, ate } = janelaDaRegua(hoje);
  const { data: cobrancas, error } = await admin.from("cobrancas")
    .select("id, unidade_id, cliente, cliente_email, valor, vencimento, status, reserva_id, invoice_url, boleto_url, descricao")
    .in("status", ["pendente", "vencido"]).gte("vencimento", de).lte("vencimento", ate)
    .not("cliente_email", "is", null).limit(2000);
  if (error) throw new Error(`cobrancas: ${error.message}`);

  const candidatos = avisosDaRegua((cobrancas || []) as CobrancaRegua[], hoje);
  const enviadas = await chavesJaEnviadas(admin, candidatos.map((a) => a.chave), hoje);
  const pendentes: AvisoRegua[] = candidatos.filter((a) => !enviadas.has(a.chave));
  resultado.candidatas = pendentes.length;
  resultado.porEtapa = resumoDosAvisos(pendentes);
  if (modo !== "ligada") return resultado;

  const daRodada = pendentes.slice(0, limite);
  resultado.adiados = pendentes.length - daRodada.length; // o que passar do teto fica para amanhã, se ainda estiver na tolerância
  for (const aviso of daRodada) {
    try {
      const r = await enviar(admin, {
        unidade_id: aviso.unidadeId, evento: aviso.evento, email: aviso.email, cliente: aviso.cliente,
        dados: dadosDoAviso(aviso), copiaFinanceira: true,
      });
      if (r.ignorado) { resultado.ignorados++; continue; }
      if (!r.ok) { resultado.erros.push(`regua ${aviso.cobrancaId} ${aviso.etapa}: ${r.erro}`); continue; }
      resultado.enviados++;
      for (const copia of await adicionaisDoCliente(admin, aviso.unidadeId, aviso.email)) {
        const c = await enviar(admin, {
          unidade_id: aviso.unidadeId, evento: aviso.evento, email: copia, cliente: aviso.cliente,
          // a cópia não leva a chave: só o titular da cobrança conta como "etapa enviada"
          dados: { ...dadosDoAviso(aviso), chave: `${aviso.chave}:copia` }, copiaFinanceira: true,
        });
        if (c.ok) resultado.copias++;
      }
    } catch (e) {
      resultado.erros.push(`regua ${aviso.cobrancaId} ${aviso.etapa}: ${(e as Error).message}`);
    }
  }
  return resultado;
}
