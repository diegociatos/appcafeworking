// ============================================================================
// Gera o PDF do contrato de parceria a partir do texto oficial
// (contratos_modelos.corpo) + os dados do parceiro. Saída em base64 (sem
// prefixo), pronta para o uploadPdf do D4Sign.
//
// Fonte Helvetica (WinAnsi) cobre os acentos do português; caracteres fora do
// WinAnsi (aspas curvas, travessão, bullet) são trocados por equivalentes ASCII
// para não quebrar o desenho.
// ============================================================================

import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";

export interface DadosParceiroContrato {
  escritorio: string;         // razão social / nome do parceiro
  documento: string;          // CPF ou CNPJ
  responsavel: string;        // assinante
  email: string;
  cidade?: string | null;
  unidade?: string | null;
}

/** Troca caracteres fora do WinAnsi por equivalentes seguros. */
function winAnsi(s: string): string {
  return (s || "")
    .replace(/[‘’‚‹›]/g, "'")
    .replace(/[“”„«»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[•●▪]/g, "-")
    .replace(/ /g, " ")
    .replace(/\t/g, "    ")
    // remove qualquer resto fora do Latin-1 imprimível
    .replace(/[^\u0009\u000A -ÿ]/g, "");
}

/** Remove marcações markdown comuns, preservando o texto legível. */
function limparMarkdown(linha: string): { texto: string; heading: boolean } {
  let t = linha;
  let heading = false;
  const h = t.match(/^(#{1,6})\s+(.*)$/);
  if (h) { t = h[2]; heading = true; }
  t = t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1").replace(/`(.+?)`/g, "$1");
  t = t.replace(/^\s*[-*]\s+/, "- ").replace(/^\s*>\s?/, "");
  if (/^\s*-{3,}\s*$/.test(linha)) return { texto: "", heading: false };
  return { texto: t.trimEnd(), heading };
}

interface Bloco { texto: string; size: number; bold: boolean; after: number; }

export async function gerarContratoPdf(opts: {
  titulo: string;
  corpo: string;
  parceiro: DadosParceiroContrato;
  versao?: number | string;
}): Promise<string> {
  const { titulo, corpo, parceiro } = opts;
  const doc = await PDFDocument.create();
  const fontR = await doc.embedFont(StandardFonts.Helvetica);
  const fontB = await doc.embedFont(StandardFonts.HelveticaBold);

  const A4 = { w: 595.28, h: 841.89 };
  const margem = 50;
  const larguraUtil = A4.w - margem * 2;
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  // Monta os blocos: título, qualificação, corpo, fecho.
  const blocos: Bloco[] = [];
  blocos.push({ texto: winAnsi(titulo), size: 15, bold: true, after: 16 });

  const qualificacao = [
    `PARCEIRO: ${parceiro.escritorio}`,
    `Documento (CPF/CNPJ): ${parceiro.documento}`,
    `Responsável: ${parceiro.responsavel}`,
    `E-mail: ${parceiro.email}`,
    parceiro.unidade ? `Unidade: ${parceiro.unidade}` : "",
    parceiro.cidade ? `Cidade: ${parceiro.cidade}` : "",
  ].filter(Boolean);
  for (const q of qualificacao) blocos.push({ texto: winAnsi(q), size: 10, bold: false, after: 2 });
  blocos.push({ texto: "", size: 10, bold: false, after: 8 });

  for (const linhaRaw of (corpo || "").split("\n")) {
    const { texto, heading } = limparMarkdown(linhaRaw);
    if (texto === "") { blocos.push({ texto: "", size: 10, bold: false, after: 6 }); continue; }
    blocos.push({ texto: winAnsi(texto), size: heading ? 12 : 10.5, bold: heading, after: heading ? 6 : 4 });
  }

  blocos.push({ texto: "", size: 10, bold: false, after: 12 });
  blocos.push({ texto: winAnsi(`Assinado eletronicamente pelas partes. Data de geração: ${hoje}.`), size: 9.5, bold: false, after: 2 });
  if (opts.versao != null) blocos.push({ texto: winAnsi(`Versão do contrato: ${opts.versao}.`), size: 9.5, bold: false, after: 2 });

  // Desenha com quebra de linha e paginação.
  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - margem;
  const novaPagina = () => { page = doc.addPage([A4.w, A4.h]); y = A4.h - margem; };

  const quebrar = (txt: string, font: typeof fontR, size: number): string[] => {
    if (txt === "") return [""];
    const linhas: string[] = [];
    for (const paragrafo of txt.split("\n")) {
      const palavras = paragrafo.split(/\s+/);
      let atual = "";
      for (const p of palavras) {
        const tentativa = atual ? `${atual} ${p}` : p;
        if (font.widthOfTextAtSize(tentativa, size) > larguraUtil && atual) {
          linhas.push(atual);
          atual = p;
        } else {
          atual = tentativa;
        }
      }
      linhas.push(atual);
    }
    return linhas;
  };

  for (const b of blocos) {
    const font = b.bold ? fontB : fontR;
    const lineHeight = b.size * 1.35;
    const linhas = quebrar(b.texto, font, b.size);
    for (const linha of linhas) {
      if (y - lineHeight < margem) novaPagina();
      if (linha !== "") {
        page.drawText(linha, { x: margem, y: y - b.size, size: b.size, font, color: rgb(0.1, 0.1, 0.1) });
      }
      y -= lineHeight;
    }
    y -= b.after;
  }

  const bytes = await doc.save();
  // Uint8Array -> base64 (sem estourar a pilha com apply).
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
