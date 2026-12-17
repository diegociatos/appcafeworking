// Cadastro de fornecedores do Contas a Pagar — regras puras.
const CAMPOS = ["nome", "tipoPessoa", "documento", "email", "telefone", "endereco", "banco", "agencia", "conta", "pix", "observacoes"];

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const soDigitos = (s) => String(s || "").replace(/\D/g, "");

export function validarFornecedor(f) {
  const dados = {};
  for (const c of CAMPOS) if (f?.[c] != null) dados[c] = String(f[c]).trim();
  if (!dados.nome) return { ok: false, erro: "Informe o nome do fornecedor." };
  return { ok: true, dados };
}

export function filtrarFornecedores(lista = [], busca = "") {
  const termo = semAcento(busca);
  const digitos = soDigitos(busca);
  const achou = (f) => !termo
    || semAcento(`${f.nome} ${f.email || ""}`).includes(termo)
    || (digitos.length >= 3 && soDigitos(f.documento).includes(digitos));
  return lista.filter(achou).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}

/** Outro cadastro com o mesmo CPF/CNPJ ou o mesmo nome, ou null. */
export function fornecedorDuplicado(lista = [], f) {
  const doc = soDigitos(f?.documento), nome = semAcento(f?.nome);
  return lista.find((x) => x.id !== f?.id && ((doc && soDigitos(x.documento) === doc) || (nome && semAcento(x.nome) === nome))) || null;
}
