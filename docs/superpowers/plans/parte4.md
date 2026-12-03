### Task 7: App — criar senha pelo link do e-mail

**Files:**
- Modify: `C:\dev\appcafe\src\lib\supabaseAuth.js`
- Create: `C:\dev\appcafe\src\pages\DefinirSenha.jsx`
- Modify: `C:\dev\appcafe\src\App.jsx`

**Interfaces:**
- Consumes: link de recuperação da Task 5, que volta ao app com os parâmetros da sessão no fragmento da URL e `type=recovery`
- Produces: `precisaDefinirSenha(): boolean` e `definirSenha(novaSenha: string): Promise<object>` em `supabaseAuth.js`; componente `DefinirSenha`

- [ ] **Step 1: Ler o retorno do link antes de carregar a sessão** — em `supabaseAuth.js`, logo antes da linha `let session = loadSession();`, inserir o conteúdo do arquivo de apoio `parte4-codigo-a.js` (abaixo, na seção "Código da Task 7").
