import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { gerarContratoPdf } from "./contratoPdf.ts";
import { verifyWebhookHmac } from "./d4sign.ts";

Deno.test("gerarContratoPdf produz um PDF válido em base64", async () => {
  const corpo = [
    "# Cláusula 1 — Objeto",
    "Este contrato estabelece a **parceria** entre as partes, com acentuação: ção, ã, é, ç.",
    "",
    "# Cláusula 2 — Taxa de Parceria",
    "- Até R$ 6.000: 20%",
    "- De R$ 6.000 a R$ 20.000: 15%",
    "- Acima de R$ 20.000: 13%",
    "",
    "Texto longo ".repeat(80),
  ].join("\n");

  const b64 = await gerarContratoPdf({
    titulo: "Contrato de Parceria — CafeWorking",
    corpo,
    versao: 1,
    parceiro: {
      escritorio: "Escritório Teste Ltda",
      documento: "12.345.678/0001-90",
      responsavel: "Fulano de Tal",
      email: "fulano@exemplo.com",
      cidade: "Belo Horizonte",
      unidade: "Luxemburgo",
    },
  });

  assert(b64.length > 1000, "base64 muito curto");
  const bytes = atob(b64);
  assertEquals(bytes.slice(0, 5), "%PDF-", "não começa com o cabeçalho PDF");
});

Deno.test("verifyWebhookHmac: null sem secret, bate com a chave certa", async () => {
  const semSecret = await verifyWebhookHmac("uuid-x", "sha256=qualquer");
  assertEquals(semSecret, null);

  Deno.env.set("D4SIGN_WEBHOOK_HMAC", "chave-secreta");
  try {
    // HMAC-SHA256("uuid-doc-123", "chave-secreta") calculado com a mesma rotina
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode("chave-secreta"),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("uuid-doc-123"));
    const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");

    assertEquals(await verifyWebhookHmac("uuid-doc-123", `sha256=${hex}`), true);
    assertEquals(await verifyWebhookHmac("uuid-doc-123", "sha256=deadbeef"), false);
    assertEquals(await verifyWebhookHmac("uuid-doc-123", null), false);
  } finally {
    Deno.env.delete("D4SIGN_WEBHOOK_HMAC");
  }
});
