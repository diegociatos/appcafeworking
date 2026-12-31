import test from "node:test";
import assert from "node:assert/strict";
import { limparDocumento, validarCpf, validarCnpj, analisarDocumento, formatarDocumento } from "../src/lib/documentoBr.js";

test("CPF: aceita válido com ou sem máscara; recusa dígito errado, repetido e tamanho errado", () => {
  assert.equal(validarCpf("529.982.247-25"), true);
  assert.equal(validarCpf("52998224725"), true);
  assert.equal(validarCpf("529.982.247-24"), false);
  assert.equal(validarCpf("111.111.111-11"), false);
  assert.equal(validarCpf("1234567890"), false);
  assert.equal(validarCpf("ABC98224725"), false);
});

test("CNPJ numérico: válido, dígito errado, repetido e tamanho errado", () => {
  assert.equal(validarCnpj("11.222.333/0001-81"), true);
  assert.equal(validarCnpj("11222333000181"), true);
  assert.equal(validarCnpj("11.222.333/0001-82"), false);
  assert.equal(validarCnpj("00.000.000/0000-00"), false);
  assert.equal(validarCnpj("1122233300018"), false);
});

test("CNPJ alfanumérico (exemplo oficial da Receita: 12.ABC.345/01DE-35)", () => {
  assert.equal(validarCnpj("12.ABC.345/01DE-35"), true);
  assert.equal(validarCnpj("12abc34501de35"), true); // minúsculas
  assert.equal(validarCnpj("12.ABC.345/01DE-36"), false);
  assert.equal(validarCnpj("12.ABC.345/01DE-3A"), false); // dígito verificador nunca é letra
});

test("analisarDocumento: vazio passa, tipo reconhecido e mensagem clara no erro", () => {
  assert.deepEqual(analisarDocumento("  "), { vazio: true, tipo: null, valido: true, motivo: "" });
  assert.deepEqual(analisarDocumento("529.982.247-25"), { vazio: false, tipo: "cpf", valido: true, motivo: "" });
  assert.equal(analisarDocumento("11.222.333/0001-81").tipo, "cnpj");
  assert.match(analisarDocumento("529.982.247-24").motivo, /CPF inválido/);
  assert.match(analisarDocumento("11.222.333/0001-82").motivo, /CNPJ inválido/);
  const curto = analisarDocumento("12345");
  assert.equal(curto.valido, false);
  assert.match(curto.motivo, /11 números \(CPF\) ou 14 caracteres \(CNPJ\)/);
});

test("formatarDocumento e limparDocumento", () => {
  assert.equal(formatarDocumento("52998224725"), "529.982.247-25");
  assert.equal(formatarDocumento("11222333000181"), "11.222.333/0001-81");
  assert.equal(formatarDocumento("12abc34501de35"), "12.ABC.345/01DE-35");
  assert.equal(formatarDocumento("123"), "123");
  assert.equal(limparDocumento(" 11.222.333/0001-81 "), "11222333000181");
  assert.equal(limparDocumento(null), "");
});
