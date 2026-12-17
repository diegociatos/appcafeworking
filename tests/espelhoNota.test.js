import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveDaNota, linkPortal, htmlEspelho, escapeHtml } from "../src/lib/espelhoNota.js";

const chave = "3106200".padEnd(50, "1");
const nota = {
  numero: "148", status: "autorizada", valor: 540, iss: 10.8, emitidaEm: "2026-12-11T15:00:00Z",
  tomador: "Farol Advocacia", tomadorDoc: "66.222.333/0001-44", descricao: "Endereço fiscal",
  pdfUrl: `https://sefin.nfse.gov.br/SefinNacional/danfse/${chave}`,
};

test("tira a chave de acesso de 50 dígitos do endereço da nota", () => {
  assert.equal(chaveDaNota(nota), chave);
  assert.equal(chaveDaNota({ pdfUrl: "https://exemplo.invalid/nota.pdf" }), null);
  assert.equal(chaveDaNota({}), null);
  assert.equal(chaveDaNota({ pdfUrl: `https://x/danfse/${chave}9` }), null);
});

test("link do Portal Nacional só existe com chave", () => {
  assert.equal(linkPortal(chave), `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`);
  assert.equal(linkPortal(null), null);
});

test("o espelho traz número, tomador, valor e a chave, e avisa que não é o DANFSe", () => {
  const h = htmlEspelho(nota, "Luxemburgo");
  for (const trecho of ["148", "Farol Advocacia", "66.222.333/0001-44", "540,00", "Luxemburgo", chave, "não substitui"]) assert.ok(h.includes(trecho), trecho);
});

test("texto digitado não vira HTML", () => {
  const h = htmlEspelho({ ...nota, descricao: `<img src=x onerror="alert(1)">` }, "U");
  assert.ok(!h.includes("<img src=x"));
  assert.equal(escapeHtml(`a<b>"c"&'d'`), "a&lt;b&gt;&quot;c&quot;&amp;&#39;d&#39;");
});

test("data de emissão sem horário não volta um dia", () => {
  assert.ok(htmlEspelho({ ...nota, emitidaEm: "2026-06-05" }, "U").includes("05/06/2026"));
});

test("nota simulada é marcada como teste", () => {
  assert.ok(htmlEspelho({ ...nota, status: "simulada", pdfUrl: "" }, "U").includes("NOTA DE TESTE"));
});
