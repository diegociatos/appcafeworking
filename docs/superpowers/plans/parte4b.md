
Código a inserir antes de `let session = loadSession();`:

```js
const FLAG_DEFINIR_SENHA = "cw_definir_senha";

// Volta do e-mail "criar sua senha": o Supabase devolve a sessão no fragmento
// da URL. Guardamos a sessão, marcamos a pendência e limpamos a URL.
function lerRetornoDoLinkDeSenha() {
  try {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const tipo = params.get("type");
    const acesso = params.get("access_token");
    if (!acesso || !["recovery", "invite"].includes(tipo)) return;
    const nova = normalize({
      access_token: acesso,
      refresh_token: params.get("refresh_token"),
      expires_in: Number(params.get("expires_in") || 3600),
      user: null,
    });
    localStor