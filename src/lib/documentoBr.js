// CPF e CNPJ: limpeza, validação dos dígitos verificadores e formatação (auditoria 30/12, seção 5).
// Puro (tests/documentoBr.test.js). O CNPJ aceita o formato alfanumérico da Receita (a partir de julho de 2026:
// 12 primeiros caracteres letras ou números, 2 dígitos verificadores finais); para CNPJ só com números o cálculo é o de sempre.

/** Só letras e números, em maiúsculas (tira pontos, barras, traços e espaços). */
export const limparDocumento = (s) => String(s ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

const valor = (ch) => ch.charCodeAt(0) - 48; // 0-9 → 0-9, A → 17, B → 18 ...

function digitoCnpj(base, pesos) {
  const soma = [...base].reduce((acc, ch, i) => acc + valor(ch) * pesos[i], 0);
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}
const PESOS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

export function validarCnpj(s) {
  const d = limparDocumento(s);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(d)) return false;
  if (/^(\d)\1{13}$/.test(d)) return false; // 00000000000000, 11111111111111...
  const d1 = digitoCnpj(d.slice(0, 12), PESOS_1);
  const d2 = digitoCnpj(d.slice(0, 12) + d1, PESOS_2);
  return d === d.slice(0, 12) + d1 + d2;
}

function digitoCpf(base, pesoInicial) {
  const soma = [...base].reduce((acc, ch, i) => acc + Number(ch) * (pesoInicial - i), 0);
  const d = 11 - (soma % 11);
  return d >= 10 ? 0 : d;
}

export function validarCpf(s) {
  const d = limparDocumento(s);
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const d1 = digitoCpf(d.slice(0, 9), 10);
  const d2 = digitoCpf(d.slice(0, 9) + d1, 11);
  return d === d.slice(0, 9) + d1 + d2;
}

/**
 * Lê o que a pessoa digitou no campo CPF/CNPJ.
 * @returns {{ vazio:boolean, tipo:"cpf"|"cnpj"|null, valido:boolean, motivo:string }}
 *   vazio → nada digitado (permitido: o cadastro de hoje aceita cliente sem documento).
 */
export function analisarDocumento(s) {
  const d = limparDocumento(s);
  if (!d) return { vazio: true, tipo: null, valido: true, motivo: "" };
  if (d.length === 11 && /^\d+$/.test(d)) {
    return validarCpf(d) ? { vazio: false, tipo: "cpf", valido: true, motivo: "" } : { vazio: false, tipo: "cpf", valido: false, motivo: "CPF inválido: confira os números." };
  }
  if (d.length === 14) {
    return validarCnpj(d) ? { vazio: false, tipo: "cnpj", valido: true, motivo: "" } : { vazio: false, tipo: "cnpj", valido: false, motivo: "CNPJ inválido: confira os caracteres." };
  }
  return { vazio: false, tipo: null, valido: false, motivo: "Informe 11 números (CPF) ou 14 caracteres (CNPJ)." };
}

/** 52998224725 → 529.982.247-25 ; 11222333000181 → 11.222.333/0001-81 ; outro tamanho volta como veio. */
export function formatarDocumento(s) {
  const d = limparDocumento(s);
  if (d.length === 11 && /^\d+$/.test(d)) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return String(s ?? "");
}
