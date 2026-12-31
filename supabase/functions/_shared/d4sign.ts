// ============================================================================
// Cliente da API REST do D4Sign (assinatura eletrônica · provedor BR).
//
// Secrets (Supabase): D4SIGN_TOKEN (tokenAPI), D4SIGN_CRYPT (cryptKey, opcional),
// D4SIGN_COFRE (uuid do cofre), D4SIGN_BASE (…/api/v1 — sandbox ou produção),
// D4SIGN_WEBHOOK_HMAC (chave do HMAC do webhook, usada só na validação).
//
// Ordem obrigatória do fluxo: uploadPdf → addSigner → sendToSigner;
// o webhook (type_post 4 assinou / 1 finalizado) devolve o status e aí baixamos
// o PDF assinado com downloadSigned.
//
// gov.br: a API não tem um campo "govbr" explícito; o ponto de autenticação
// gov.br é oferecido ao signatário na hora de assinar (quando habilitado no
// plano). Por isso o padrão aqui é assinatura remota comum (certificadoicpbr=0,
// assinatura_presencial=0); confirmar no sandbox se a opção gov.br aparece.
// ============================================================================

export interface D4SignConfig {
  base: string;
  token: string;
  crypt: string;
  cofre: string;
}

/** Lê os secrets. Lança se faltar o token ou o cofre (sem eles não dá pra enviar). */
export function d4signConfig(): D4SignConfig {
  const base = (Deno.env.get("D4SIGN_BASE") || "https://sandbox.d4sign.com.br/api/v1").replace(/\/+$/, "");
  const token = Deno.env.get("D4SIGN_TOKEN") || "";
  const crypt = Deno.env.get("D4SIGN_CRYPT") || "";
  const cofre = Deno.env.get("D4SIGN_COFRE") || "";
  if (!token) throw new Error("D4SIGN_TOKEN ausente");
  if (!cofre) throw new Error("D4SIGN_COFRE ausente");
  return { base, token, crypt, cofre };
}

export function d4signConfigurado(): boolean {
  return Boolean(Deno.env.get("D4SIGN_TOKEN") && Deno.env.get("D4SIGN_COFRE"));
}

/** Monta a URL com tokenAPI/cryptKey na query (como a API exige). */
function d4url(cfg: D4SignConfig, path: string): string {
  const qs = new URLSearchParams({ tokenAPI: cfg.token });
  if (cfg.crypt) qs.set("cryptKey", cfg.crypt);
  return `${cfg.base}${path}?${qs.toString()}`;
}

async function d4post(cfg: D4SignConfig, path: string, body: unknown): Promise<unknown> {
  const res = await fetch(d4url(cfg, path), {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify(body),
  });
  const texto = await res.text();
  let data: unknown = null;
  try { data = texto ? JSON.parse(texto) : null; } catch { data = texto; }
  if (!res.ok) {
    const msg = typeof data === "object" && data && "message" in (data as Record<string, unknown>)
      ? String((data as Record<string, unknown>).message)
      : (texto || res.statusText);
    throw new Error(`D4Sign ${path} ${res.status}: ${msg.slice(0, 300)}`);
  }
  return data;
}

// ---- Upload do PDF ao cofre -----------------------------------------------

/** Sobe um PDF (base64 puro, sem prefixo data:) ao cofre e devolve o uuid do documento. */
export async function uploadPdf(cfg: D4SignConfig, pdfBase64: string, nome: string): Promise<string> {
  const limpo = pdfBase64.replace(/^data:application\/pdf;base64,/, "");
  const data = await d4post(cfg, `/documents/${cfg.cofre}/uploadbinary`, {
    base64_binary_file: limpo,
    mime_type: "application/pdf",
    name: nome,
  }) as Record<string, unknown>;
  const uuid = data?.uuid || data?.uuidDoc || data?.["uuid-document"];
  if (!uuid || typeof uuid !== "string") throw new Error(`D4Sign upload sem uuid: ${JSON.stringify(data).slice(0, 200)}`);
  return uuid;
}

// ---- Signatário ------------------------------------------------------------

export interface Signatario {
  email: string;
  act?: string;                 // "1" assinar (padrão), "2" aprovar, "4" assinar como parte…
  foreign?: string;             // "0" tem CPF (padrão)
  certificadoicpbr?: string;    // "0" padrão D4Sign (padrão), "1" ICP-Brasil
  assinatura_presencial?: string; // "0" remota (padrão)
  name?: string;                // ignorado se a conta não usar
}

/** Adiciona um ou mais signatários ao documento. */
export async function addSigner(cfg: D4SignConfig, uuidDoc: string, signatarios: Signatario[]): Promise<unknown> {
  const signers = signatarios.map((s) => ({
    email: s.email,
    act: s.act ?? "1",
    foreign: s.foreign ?? "0",
    certificadoicpbr: s.certificadoicpbr ?? "0",
    assinatura_presencial: s.assinatura_presencial ?? "0",
    ...(s.name ? { name: s.name } : {}),
  }));
  return await d4post(cfg, `/documents/${uuidDoc}/createlist`, { signers });
}

// ---- Enviar para assinatura ------------------------------------------------

export interface EnvioOpts {
  message?: string;
  skipEmail?: boolean;  // true = não envia e-mail (embed/presencial). Padrão false.
  workflow?: boolean;   // true = ordem obrigatória. Padrão false (paralelo).
}

export async function sendToSigner(cfg: D4SignConfig, uuidDoc: string, opts: EnvioOpts = {}): Promise<unknown> {
  const skip = opts.skipEmail ? "1" : "0";
  return await d4post(cfg, `/documents/${uuidDoc}/sendtosigner`, {
    skip_email: skip,
    workflow: opts.workflow ? "1" : "0",
    ...(opts.message && skip === "0" ? { message: opts.message } : {}),
  });
}

// ---- Baixar o documento assinado ------------------------------------------

/** Pede o PDF assinado. Devolve a URL temporária do D4Sign (baixar logo). */
export async function downloadSigned(cfg: D4SignConfig, uuidDoc: string): Promise<{ url: string; name: string }> {
  const data = await d4post(cfg, `/documents/${uuidDoc}/download`, {
    type: "pdf",
    language: "pt",
  }) as Record<string, unknown>;
  const url = String(data?.url || "");
  if (!url) throw new Error(`D4Sign download sem url: ${JSON.stringify(data).slice(0, 200)}`);
  return { url, name: String(data?.name || `${uuidDoc}.pdf`) };
}

/** Status/lista de signatários do documento (signed "1"/"0"). */
export async function listStatus(cfg: D4SignConfig, uuidDoc: string): Promise<unknown> {
  const res = await fetch(d4url(cfg, `/documents/${uuidDoc}/list`), {
    method: "GET",
    headers: { "accept": "application/json" },
  });
  return res.ok ? await res.json().catch(() => null) : null;
}

// ---- Webhook ---------------------------------------------------------------

/** Cadastra o webhook do cofre (ou documento) na URL pública. type: "cofre" | "documento". */
export async function registerWebhook(cfg: D4SignConfig, uuid: string, url: string, type: "cofre" | "documento" = "cofre"): Promise<unknown> {
  return await d4post(cfg, `/webhooks/v2/`, { type, uuid, url });
}

/**
 * Valida o HMAC do webhook. O D4Sign manda `Content-Hmac: sha256=<hex>` =
 * HMAC-SHA256 do uuid do documento, usando D4SIGN_WEBHOOK_HMAC como chave.
 * Sem o secret configurado, devolve null (caller decide se aceita no sandbox).
 */
export async function verifyWebhookHmac(uuidDoc: string, header: string | null): Promise<boolean | null> {
  const secret = Deno.env.get("D4SIGN_WEBHOOK_HMAC") || "";
  if (!secret) return null;
  if (!header) return false;
  const esperado = header.replace(/^sha256=/i, "").trim().toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(uuidDoc));
  const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
  // Comparação de tempo constante.
  if (hex.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return diff === 0;
}

// ---- Eventos do webhook (type_post) ---------------------------------------
export const D4SIGN_EVENTO = {
  FINALIZADO: "1",
  EMAIL_NAO_ENVIADO: "2",
  CANCELADO: "3",
  ASSINADO: "4",
} as const;
