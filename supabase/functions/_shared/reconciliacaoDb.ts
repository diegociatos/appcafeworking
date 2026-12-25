// ============================================================================
// Reconciliação diária — pergunta ao Asaas e ao Inter o que mudou sem webhook.
//
// MODO, separado por etapa:
//   Asaas (secret RECONCILIA_FINANCEIRO): só corrige com "aplicar", porque
//     repete o evento pelo asaas-webhook, que faz baixa, nota e avisos.
//   Boletos (secret RECONCILIA_BOLETOS): corrige por padrão (só o status do
//     boleto); "relatorio" desliga.
//
// Limites: poucas consultas por rodada (cada uma é uma chamada externa) e um
// prazo de relógio; o que sobrar entra na fatia do dia seguinte.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { asaas, type CredAsaas, credenciaisAsaas } from "./asaas.ts";
import { getBankCredentials } from "./vault.ts";
import { type BankAccount, getProvider } from "./banks/index.ts";
import {
  type DivergenciaAsaas, divergenciaAsaas, divergenciaBoleto, fatiaDoDia, type ModoReconciliacao, modoDaReconciliacao,
  modoDosBoletos,
} from "./reconciliacao.ts";
import { somarDias } from "./ciclo.ts";

export const MAX_ASAAS_POR_RODADA = 120;
export const MAX_BOLETOS_POR_RODADA = 100;
/** Teto de tempo da etapa (a rotina-diaria ainda tem outras etapas e o limite da função). */
export const PRAZO_ETAPA_MS = 45_000;

export interface Achado {
  id: string;
  referencia: string;
  de: string;
  para: string;
  corrigido: boolean;
}

export interface ResultadoEtapa {
  verificados: number;
  divergencias: Achado[];
  corrigidos: number;
  erros: string[];
  interrompida: boolean;
}

export interface ResultadoReconciliacao {
  modo: ModoReconciliacao;
  modoBoletos: ModoReconciliacao;
  asaas: ResultadoEtapa;
  boletos: ResultadoEtapa;
}

const vazia = (): ResultadoEtapa => ({ verificados: 0, divergencias: [], corrigidos: 0, erros: [], interrompida: false });

// --- Asaas -----------------------------------------------------------------

export interface PagamentoAsaas {
  status?: string;
  deleted?: boolean;
  // deno-lint-ignore no-explicit-any
  [k: string]: any;
}

export interface OpcoesAsaas {
  modo?: ModoReconciliacao;
  limite?: number;
  prazoMs?: number;
  consultar?: (unidadeId: string, paymentId: string) => Promise<PagamentoAsaas | null>;
  reaplicar?: (evento: string, pagamento: PagamentoAsaas) => Promise<void>;
}

/** Repete o evento no asaas-webhook como se o Asaas o tivesse enviado agora. */
export async function reaplicarNoWebhook(evento: string, pagamento: PagamentoAsaas): Promise<void> {
  const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  if (!base) throw new Error("SUPABASE_URL não configurada");
  const token = Deno.env.get("ASAAS_WEBHOOK_TOKEN") || "";
  const r = await fetch(`${base}/functions/v1/asaas-webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "asaas-access-token": token } : {}) },
    body: JSON.stringify({ event: evento, payment: pagamento }),
  });
  if (!r.ok) {
    const corpo = await r.json().catch(() => ({}));
    throw new Error(`asaas-webhook ${r.status}: ${corpo?.error || "falhou"}`);
  }
}

export async function reconciliarAsaas(admin: SupabaseClient, hoje: string, opts: OpcoesAsaas = {}): Promise<ResultadoEtapa> {
  const modo = opts.modo ?? modoDaReconciliacao();
  const limite = opts.limite ?? MAX_ASAAS_POR_RODADA;
  const limiteTempo = Date.now() + (opts.prazoMs ?? PRAZO_ETAPA_MS);
  const reaplicar = opts.reaplicar ?? reaplicarNoWebhook;
  const r = vazia();

  const creds = new Map<string, CredAsaas | null>();
  const consultar = opts.consultar ?? (async (unidadeId: string, paymentId: string) => {
    if (!creds.has(unidadeId)) creds.set(unidadeId, await credenciaisAsaas(admin, unidadeId));
    const cred = creds.get(unidadeId);
    if (!cred) throw new Error(`unidade ${unidadeId} sem credencial do Asaas`);
    return await asaas(cred, `/payments/${paymentId}`) as PagamentoAsaas;
  });

  const { data, error } = await admin.from("cobrancas")
    .select("id, unidade_id, asaas_payment_id, status, vencimento")
    .in("status", ["pendente", "vencido"]).not("asaas_payment_id", "is", null)
    .gte("vencimento", somarDias(hoje, -180)).lte("vencimento", somarDias(hoje, 2))
    .order("vencimento", { ascending: true }).limit(1000);
  if (error) throw new Error(`cobrancas: ${error.message}`);

  for (const c of fatiaDoDia(data || [], limite, hoje)) {
    if (Date.now() > limiteTempo) { r.interrompida = true; break; }
    try {
      const pagamento = await consultar(c.unidade_id, c.asaas_payment_id);
      r.verificados++;
      if (!pagamento) continue;
      const d: DivergenciaAsaas | null = divergenciaAsaas({ status: c.status }, pagamento);
      if (!d) continue;
      const achado: Achado = { id: c.id, referencia: c.asaas_payment_id, de: d.de, para: d.para, corrigido: false };
      if (modo === "aplicar") {
        await reaplicar(d.evento, pagamento);
        achado.corrigido = true;
        r.corrigidos++;
      }
      r.divergencias.push(achado);
    } catch (e) {
      r.erros.push(`asaas ${c.asaas_payment_id}: ${(e as Error).message}`);
    }
  }
  return r;
}

// --- Boletos de banco (Inter) ----------------------------------------------

export interface ConsultaBoleto {
  status: string;
  pagoEm?: string | null;
}

export interface OpcoesBoletos {
  modo?: ModoReconciliacao;
  limite?: number;
  prazoMs?: number;
  consultar?: (boleto: { bank_account_id: string; banco_boleto_id: string }) => Promise<ConsultaBoleto>;
}

export async function reconciliarBoletos(admin: SupabaseClient, hoje: string, opts: OpcoesBoletos = {}): Promise<ResultadoEtapa> {
  const modo = opts.modo ?? modoDosBoletos();
  const limite = opts.limite ?? MAX_BOLETOS_POR_RODADA;
  const limiteTempo = Date.now() + (opts.prazoMs ?? PRAZO_ETAPA_MS);
  const r = vazia();

  const provedores = new Map<string, ReturnType<typeof getProvider>>();
  const consultar = opts.consultar ?? (async (b: { bank_account_id: string; banco_boleto_id: string }) => {
    let provedor = provedores.get(b.bank_account_id);
    if (!provedor) {
      const { data: conta } = await admin.from("bank_accounts").select("*").eq("id", b.bank_account_id).maybeSingle();
      if (!conta) throw new Error(`conta bancária ${b.bank_account_id} não encontrada`);
      const creds = await getBankCredentials(admin, (conta as { credenciais_ref: string }).credenciais_ref);
      provedor = getProvider(conta as BankAccount, creds);
      provedores.set(b.bank_account_id, provedor);
    }
    return await provedor.consultarBoleto(b.banco_boleto_id);
  });

  const { data, error } = await admin.from("boletos")
    .select("id, bank_account_id, banco_boleto_id, status, vencimento, seu_numero")
    .in("status", ["emitido", "registrado", "vencido"]).not("banco_boleto_id", "is", null)
    .order("vencimento", { ascending: true }).limit(1000);
  if (error) throw new Error(`boletos: ${error.message}`);

  const contasComErro = new Set<string>();
  for (const b of fatiaDoDia(data || [], limite, hoje)) {
    if (Date.now() > limiteTempo) { r.interrompida = true; break; }
    if (contasComErro.has(b.bank_account_id)) continue; // conta com credencial/banco fora do ar: um erro por conta basta
    try {
      const banco = await consultar(b);
      r.verificados++;
      const d = divergenciaBoleto(b.status, banco.status);
      if (!d) continue;
      const achado: Achado = { id: b.id, referencia: b.seu_numero || b.banco_boleto_id, de: d.de, para: d.para, corrigido: false };
      if (modo === "aplicar") {
        const patch: Record<string, unknown> = { status: d.para };
        if (d.para === "pago") patch.paid_at = banco.pagoEm ?? new Date().toISOString();
        // só atualiza se ninguém mexeu no boleto desde a leitura
        const { data: feito, error: uErr } = await admin.from("boletos").update(patch).eq("id", b.id).eq("status", b.status).select("id");
        if (uErr) throw new Error(uErr.message);
        if (feito?.length) { achado.corrigido = true; r.corrigidos++; }
      }
      r.divergencias.push(achado);
    } catch (e) {
      contasComErro.add(b.bank_account_id);
      r.erros.push(`boleto ${b.seu_numero || b.id}: ${(e as Error).message}`);
    }
  }
  return r;
}

export async function reconciliarFinanceiro(
  admin: SupabaseClient,
  hoje: string,
  opts: { asaas?: OpcoesAsaas; boletos?: OpcoesBoletos } = {},
): Promise<ResultadoReconciliacao> {
  const modo = opts.asaas?.modo ?? modoDaReconciliacao();
  const modoBoletos = opts.boletos?.modo ?? modoDosBoletos();
  // uma etapa fora do ar não derruba a outra
  const guardar = async (f: () => Promise<ResultadoEtapa>, nome: string): Promise<ResultadoEtapa> => {
    try { return await f(); } catch (e) { const x = vazia(); x.erros.push(`${nome}: ${(e as Error).message}`); return x; }
  };
  return {
    modo,
    modoBoletos,
    asaas: await guardar(() => reconciliarAsaas(admin, hoje, { ...opts.asaas, modo }), "asaas"),
    boletos: await guardar(() => reconciliarBoletos(admin, hoje, { ...opts.boletos, modo: modoBoletos }), "boletos"),
  };
}
