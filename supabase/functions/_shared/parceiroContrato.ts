// ============================================================================
// Envia o contrato de parceria para assinatura no D4Sign (gov.br).
//
// Chamado pela aprovar-parceiro em SEGUNDO PLANO (EdgeRuntime.waitUntil): gera o
// PDF a partir do texto oficial (contratos_modelos.corpo) + os dados do parceiro,
// sobe ao cofre, adiciona o parceiro como signatário e dispara o envio. Grava o
// andamento em parceiro_contratos; o d4sign-webhook completa com o PDF assinado.
//
// Nunca lança para fora: falha vira registro status='erro' e aviso no log — não
// desfaz a aprovação.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { ContratoVigente } from "./contratos.ts";
import { gerarContratoPdf } from "./contratoPdf.ts";
import { addSigner, d4signConfig, d4signConfigurado, sendToSigner, uploadPdf } from "./d4sign.ts";

const APP_URL = Deno.env.get("APP_URL") ?? "https://app.cafeworking.com.br";

export interface DadosParceiroEnvio {
  contaId: string;
  unidadeId: string | null;
  escritorio: string;
  documento: string;
  responsavel: string;
  email: string;
  cidade?: string | null;
  unidadeNome?: string | null;
  aceiteId?: string | null;
}

/** Já existe um contrato em andamento/assinado para esta conta? (evita duplicar no reenvio da aprovação) */
async function jaEnviado(admin: SupabaseClient, contaId: string): Promise<boolean> {
  const { data } = await admin
    .from("parceiro_contratos")
    .select("id")
    .eq("conta_id", contaId)
    .in("status", ["enviado", "assinado", "finalizado"])
    .limit(1);
  return (data?.length ?? 0) > 0;
}

export async function enviarContratoParaAssinatura(
  admin: SupabaseClient,
  vigente: ContratoVigente,
  p: DadosParceiroEnvio,
): Promise<{ ok: boolean; motivo?: string; uuid?: string }> {
  if (!d4signConfigurado()) {
    console.log("[parceiroContrato] D4Sign não configurado — envio pulado");
    return { ok: false, motivo: "d4sign_nao_configurado" };
  }
  if (await jaEnviado(admin, p.contaId)) {
    console.log(`[parceiroContrato] contrato já enviado para ${p.contaId} — pulado`);
    return { ok: false, motivo: "ja_enviado" };
  }

  // registra a intenção (status pendente) para rastrear mesmo se algo falhar
  const { data: reg, error: errReg } = await admin
    .from("parceiro_contratos")
    .insert({
      conta_id: p.contaId,
      unidade_id: p.unidadeId,
      aceite_id: p.aceiteId ?? null,
      modelo_id: vigente.id,
      provider: "d4sign",
      status: "pendente",
      signer_email: p.email,
    })
    .select("id")
    .single();
  if (errReg || !reg) {
    console.error("[parceiroContrato] insert pendente:", errReg?.message);
    return { ok: false, motivo: "insert" };
  }
  const registroId = reg.id as string;

  try {
    const base64 = await gerarContratoPdf({
      titulo: vigente.titulo || "Contrato de Parceria — CafeWorking",
      corpo: vigente.corpo || "",
      versao: vigente.versao,
      parceiro: {
        escritorio: p.escritorio,
        documento: p.documento,
        responsavel: p.responsavel,
        email: p.email,
        cidade: p.cidade ?? null,
        unidade: p.unidadeNome ?? null,
      },
    });

    const cfg = d4signConfig();
    const nome = `Contrato de Parceria - ${p.escritorio}`.slice(0, 120);
    const uuid = await uploadPdf(cfg, base64, nome);
    await addSigner(cfg, uuid, [{ email: p.email, name: p.responsavel, act: "1" }]);
    await sendToSigner(cfg, uuid, {
      message: `Olá, ${p.responsavel}. Segue o contrato de parceria da CafeWorking para sua assinatura. Após assinar, o acesso ao painel é liberado. ${APP_URL}`,
    });

    await admin.from("parceiro_contratos").update({
      uuid_document: uuid, status: "enviado", enviado_em: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("id", registroId);

    console.log(`[parceiroContrato] enviado ${uuid} para ${p.email}`);
    return { ok: true, uuid };
  } catch (e) {
    const msg = (e as Error).message || "falha ao enviar";
    console.error("[parceiroContrato] erro:", msg);
    await admin.from("parceiro_contratos").update({
      status: "erro", erro: msg.slice(0, 500), updated_at: new Date().toISOString(),
    }).eq("id", registroId);
    return { ok: false, motivo: "envio" };
  }
}
