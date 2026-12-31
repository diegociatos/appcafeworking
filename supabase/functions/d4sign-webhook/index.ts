// ============================================================================
// Edge Function: d4sign-webhook   (público · deploy com verify_jwt=false)
//
// Recebe os eventos de assinatura do D4Sign (type_post) e atualiza
// parceiro_contratos. Em type_post=1 (finalizado) baixa o PDF assinado e guarda
// no bucket contratos-assinados.
//
// PRECISA de verify_jwt=false em supabase/config.toml, senão o gateway do
// Supabase responde 401 antes de a função rodar (mesmo caso do asaas-webhook).
//
// Segurança: valida o header Content-Hmac (HMAC-SHA256 do uuid com a chave
// D4SIGN_WEBHOOK_HMAC). Sem a chave configurada (sandbox), aceita e só loga.
//
// type_post: 1 finalizado · 2 e-mail não enviado · 3 cancelado · 4 assinado.
// Responde sempre 200 rápido (o D4Sign reenvia em caso de falha).
// ============================================================================

import { adminClient } from "../_shared/supabaseAdmin.ts";
import {
  d4signConfig, d4signConfigurado, D4SIGN_EVENTO, downloadSigned, verifyWebhookHmac,
} from "../_shared/d4sign.ts";

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

function ok(body: unknown = { ok: true }, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Aceita JSON ou form-data e devolve um objeto plano. */
async function lerCorpo(req: Request): Promise<Linha> {
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  try {
    if (ct.includes("application/json")) return (await req.json()) as Linha;
    if (ct.includes("form-data") || ct.includes("x-www-form-urlencoded")) {
      const fd = await req.formData();
      const obj: Linha = {};
      for (const [k, v] of fd.entries()) obj[k] = typeof v === "string" ? v : v.name;
      return obj;
    }
    const txt = await req.text();
    return txt ? JSON.parse(txt) : {};
  } catch {
    return {};
  }
}

async function guardarPdfAssinado(admin: Linha, contrato: Linha): Promise<string | null> {
  try {
    const cfg = d4signConfig();
    const { url } = await downloadSigned(cfg, contrato.uuid_document);
    const resp = await fetch(url);
    if (!resp.ok) { console.error(`[d4sign-webhook] download ${contrato.uuid_document}: HTTP ${resp.status}`); return null; }
    const bytes = new Uint8Array(await resp.arrayBuffer());
    const path = `${contrato.conta_id}/${contrato.uuid_document}.pdf`;
    const { error } = await admin.storage.from("contratos-assinados").upload(path, bytes, {
      contentType: "application/pdf", upsert: true,
    });
    if (error) { console.error("[d4sign-webhook] storage:", error.message); return null; }
    return path;
  } catch (e) {
    console.error("[d4sign-webhook] guardarPdfAssinado:", (e as Error).message);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return ok();
  if (req.method !== "POST") return ok({ error: "método" }, 405);

  const corpo = await lerCorpo(req);
  const uuid = String(corpo.uuid || corpo.uuid_document || "");
  const typePost = String(corpo.type_post ?? corpo.typePost ?? "");
  if (!uuid) return ok({ ignorado: "sem uuid" });

  // Validação do HMAC (quando a chave existe)
  const hmacOk = await verifyWebhookHmac(uuid, req.headers.get("content-hmac"));
  if (hmacOk === false) {
    console.error(`[d4sign-webhook] HMAC inválido para ${uuid}`);
    return ok({ error: "hmac" }, 401);
  }

  const admin = adminClient();
  const { data: contrato } = await admin
    .from("parceiro_contratos").select("*").eq("uuid_document", uuid).maybeSingle();
  if (!contrato) {
    console.log(`[d4sign-webhook] documento desconhecido ${uuid} (type_post ${typePost})`);
    return ok({ ignorado: "documento desconhecido" });
  }

  const agora = new Date().toISOString();
  const patch: Linha = { updated_at: agora };

  if (typePost === D4SIGN_EVENTO.ASSINADO) {
    if (contrato.status !== "finalizado") patch.status = "assinado";
    patch.assinado_em = contrato.assinado_em || agora;
  } else if (typePost === D4SIGN_EVENTO.FINALIZADO) {
    patch.status = "finalizado";
    patch.finalizado_em = agora;
    if (d4signConfigurado() && !contrato.signed_pdf_path) {
      const path = await guardarPdfAssinado(admin, contrato);
      if (path) patch.signed_pdf_path = path;
    }
  } else if (typePost === D4SIGN_EVENTO.CANCELADO) {
    patch.status = "cancelado";
  } else if (typePost === D4SIGN_EVENTO.EMAIL_NAO_ENVIADO) {
    patch.erro = String(corpo.message || "E-mail não entregue ao signatário").slice(0, 500);
  } else {
    console.log(`[d4sign-webhook] type_post ${typePost} para ${uuid} (sem ação)`);
    return ok({ ignorado: `type_post ${typePost}` });
  }

  const { error } = await admin.from("parceiro_contratos").update(patch).eq("id", contrato.id);
  if (error) { console.error("[d4sign-webhook] update:", error.message); return ok({ error: "update" }, 500); }
  return ok({ ok: true, status: patch.status ?? contrato.status });
});
