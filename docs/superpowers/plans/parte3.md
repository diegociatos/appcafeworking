### Task 6: App — campos da vitrine no plano e desconto do anual

**Files:**
- Modify: `C:\dev\appcafe\src\pages\Planos.jsx` (`PlanoForm` e cabeçalho da página)
- Modify: `C:\dev\appcafe\src\lib\store.jsx`

**Interfaces:**
- Produces: doc do plano com `categoria`, `venderNoSite`, `sobConsulta`, `destaque`, `beneficios: string[]`, `prazoMinimoMeses: number`, `ordem: number | ""`; store expõe `configVenda: { descontoAnualPct: number }` e `setConfigVenda`, gravado em `app_state` entity `configVenda`, item `geral` (lido pelas Tasks 3 e 4).

O app não tem runner de teste de componente; a verificação é lint + build + checagem no navegador.

- [ ] **Step 1: Estado no store** — em `store.jsx`, logo depois da linha `const [contratos, setContratos] = useState(seedOr(seedContratos));` acrescentar:

```jsx
  // Desconto do plano anual (%), usado na vitrine e no checkout do site.
  const [configVenda, setConfigVenda] = useState({ descontoAnualPct: 10 });
```

Depois da linha que grava `cobrancaTemplate` com `_gravarDocGlobal`, acrescentar:

```jsx
  useEffect(() => { _gravarDocGlobal("configVenda", configVenda); }, [configVenda, activeUnit]); // eslint-disable-line react-hooks/exhaustive-deps
```

Na hidratação, depois da linha `if (coDoc?.itens?.length) setCrmOrigens(coDoc.itens);` acrescentar:

```jsx
        const cvDoc = pickDocGlobal("configVenda");
        if (cvDoc && Number.isFinite(Number(cvDoc.descontoAnualPct))) setConfigVenda({ descontoAnualPct: Number(cvDoc.descontoAnualPct) });
```

Expor no contexto: rodar `Select-String -Path src\lib\store.jsx -Pattern "ajustarCredito,"` e, em cada ocorrência (objeto de valor e array de dependências), acrescentar `configVenda, setConfigVenda,` logo depois de `ajustarCredito,`.

- [ ] **Step 2: Estado do formulário** — em `Planos.jsx`, dentro do `useState` de `PlanoForm`, trocar a linha:

```jsx
    emiteNF: inicial.emiteNF !== false, descricao: inicial.descricao || "",
```

por:

```jsx
    emiteNF: inicial.emiteNF !== false, descricao: inicial.descricao || "",
    categoria: inicial.categoria || "", venderNoSite: inicial.venderNoSite === true,
    sobConsulta: inicial.sobConsulta === true, destaque: inicial.destaque || "",
    beneficiosTexto: (inicial.beneficios || []).join("\n"),
    prazoMinimoMeses: inicial.prazoMinimoMeses ?? 0, ordem: inicial.ordem ?? "",
```

Trocar `const valido = f.nome.trim() && +f.preco > 0;` por:

```jsx
  const valido = f.nome.trim() && (f.sobConsulta || +f.preco > 0) && (!f.venderNoSite || f.categoria);
  const setB = (k) => (e) => setF({ ...f, [k]: e.target.checked });
```

- [ ] **Step 3: Bloco "Site" no formulário** — logo depois do `<Field label="Descrição (aparece para o cliente)">…</Field>` acrescentar:

```jsx
      <div style={{ background: C.cream2, borderRadius: 12, padding: 14, marginBottom: 14 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 10 }}>Site</div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={f.venderNoSite} onChange={setB("venderNoSite")} /> Publicar no site
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 10, cursor: "pointer" }}>
          <input type="checkbox" checked={f.sobConsulta} onChange={setB("sobConsulta")} /> Preço sob consulta (o site mostra "Pedir proposta")
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Categoria" style={{ marginBottom: 0 }}>
            <select value={f.categoria} onChange={set("categoria")} style={inp}>
              <option value="">Sem categoria</option>
              <option value="endereco_fiscal">Endereço fiscal</option>
              <option value="coworking">Coworking</option>
              <option value="sala_privativa">Sala privativa</option>
            </select>
          </Field>
          <Field label="Selo do card" style={{ marginBottom: 0 }}>
            <input value={f.destaque} onChange={set("destaque")} style={inp} placeholder="Mais procurado" />
          </Field>
          <Field label="Prazo mínimo no mensal (meses)" style={{ marginBottom: 0 }}>
            <input type="number" min="0" value={f.prazoMinimoMeses} onChange={set("prazoMinimoMeses")} style={inp} />
          </Field>
          <Field label="Ordem na vitrine" style={{ marginBottom: 0 }}>
            <input type="number" min="0" value={f.ordem} onChange={set("ordem")} style={inp} placeholder="1" />
          </Field>
        </div>
        <Field label="O que inclui (um item por linha)" style={{ marginTop: 10, marginBottom: 0 }}>
          <textarea value={f.beneficiosTexto} onChange={set("beneficiosTexto")} rows={4} style={{ ...inp, height: "auto", resize: "vertical" }} placeholder={"Endereço para CNPJ\nRecebimento de correspondências"} />
        </Field>
        {f.venderNoSite && !f.categoria && <div style={{ fontSize: 12, color: C.red, marginTop: 8 }}>Escolha a categoria para publicar no site.</div>}
      </div>
```

- [ ] **Step 4: Salvar os campos normalizados** — trocar o `onClick` do botão de salvar:

```jsx
onClick={() => valido && onSave({ ...f, preco: +f.preco })}
```

por:

```jsx
onClick={() => {
  if (!valido) return;
  const { beneficiosTexto, ...resto } = f;
  onSave({
    ...resto,
    preco: f.sobConsulta ? 0 : +f.preco,
    prazoMinimoMeses: Math.max(0, Math.floor(+f.prazoMinimoMeses || 0)),
    ordem: f.ordem === "" ? "" : Math.floor(+f.ordem),
    beneficios: beneficiosTexto.split("\n").map((b) => b.trim()).filter(Boolean),
  });
}}
```

- [ ] **Step 5: Desconto do anual no topo da página** — em `Planos()`, acrescentar `configVenda, setConfigVenda` à desestruturação de `useStore()` e, logo antes do grid de `Kpi`, inserir:

```jsx
      <Card style={{ marginBottom: 18, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 600 }}>Desconto do plano anual</div>
          <div style={{ fontSize: 12.5, color: C.text3 }}>Aplicado a todos os planos mensais no site: 12 mensalidades menos este percentual, no PIX, boleto ou cartão à vista.</div>
        </div>
        <input type="number" min="0" max="50" step="1" value={configVenda.descontoAnualPct}
          onChange={(e) => setConfigVenda({ descontoAnualPct: Math.min(50, Math.max(0, Math.floor(+e.target.value || 0))) })}
          style={{ ...inp, width: 90 }} aria-label="Desconto do plano anual em porcentagem" />
        <span style={{ color: C.text3 }}>%</span>
      </Card>
```

Confirmar que `inp` e `Card` já estão importados no topo de `Planos.jsx` (`Select-String -Path src\pages\Planos.jsx -Pattern "import"`); se `inp` não estiver, acrescentá-lo ao import de `../lib/theme.js`.

- [ ] **Step 6: Lint e build**

Run: `cd C:\dev\appcafe && npm run lint && npm run build`
Expected: lint `0 problems`; build conclui sem erro

- [ ] **Step 7: Conferir no navegador** — `npm run dev`, abrir Planos (modo demo), criar plano "Fiscal Pro" com preço 149, categoria Endereço fiscal, publicar no site, selo "Mais procurado", 3 itens em "O que inclui", prazo 6; salvar, reabrir e confirmar que os campos voltam preenchidos; marcar "sob consulta" e confirmar que salva sem preço; mudar o desconto para 12 e recarregar a página confirmando o valor.

- [ ] **Step 8: Commit**

```bash
git add src/pages/Planos.jsx src/lib/store.jsx
git commit -m "feat(planos): campos da vitrine do site e desconto do plano anual"
```

---
