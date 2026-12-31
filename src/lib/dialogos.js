// ============================================================================
// Confirmações e avisos do app (auditoria 30/12, seção 18): substituem confirm()/alert()
// nativos por um diálogo e avisos (toasts) no visual do app. Sem React aqui: o
// <DialogosHost /> (components/DialogosHost.jsx) registra-se e desenha.
//
//   await confirmar("Texto…", { titulo?, textoConfirmar?, textoCancelar?, perigo? }) → true | false
//   avisar.erro("…") / avisar.sucesso("…") / avisar.info("…")   (não bloqueia)
//
// Sem host montado (testes, ou antes de o app subir) cai no confirm()/alert() do navegador,
// e se nem isso existir, confirmar() devolve false (não faz a ação) e avisar() só registra.
// ============================================================================

let host = null;

/** O host chama isto ao montar e recebe de volta a função que desfaz o registro. */
export function registrarHost(fn) {
  host = fn;
  return () => { if (host === fn) host = null; };
}

export function confirmar(mensagem, opcoes = {}) {
  if (host) return new Promise((resolver) => host({ tipo: "confirmar", mensagem: String(mensagem ?? ""), ...opcoes, resolver }));
  if (typeof window !== "undefined" && typeof window.confirm === "function") return Promise.resolve(window.confirm(String(mensagem ?? "")));
  return Promise.resolve(false);
}

function emitir(mensagem, nivel) {
  const texto = String(mensagem ?? "");
  if (host) { host({ tipo: "aviso", mensagem: texto, nivel }); return; }
  if (typeof window !== "undefined" && typeof window.alert === "function") { window.alert(texto); return; }
  console.warn(`[${nivel}] ${texto}`);
}

export const avisar = Object.assign((mensagem) => emitir(mensagem, "info"), {
  erro: (mensagem) => emitir(mensagem, "erro"),
  sucesso: (mensagem) => emitir(mensagem, "sucesso"),
  info: (mensagem) => emitir(mensagem, "info"),
});

/** Quanto tempo (ms) o aviso fica na tela: erro fica mais, para dar tempo de ler. */
export const duracaoDoAviso = (nivel) => (nivel === "erro" ? 10000 : nivel === "sucesso" ? 4500 : 7000);
