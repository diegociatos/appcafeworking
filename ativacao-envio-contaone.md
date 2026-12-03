# Ativação do envio CRM → ContaOne (Entrega 2A): passo a passo

Data: 24/11/2026. Estado de partida: lado do CRM **publicado e desligado** (#158). Lado do ContaOne
**pronto em branch local, não publicado** (`feat/crm-fatura-entrada`, pasta `C:\dev\contaone-crm-fatura`).
Cada etapa abaixo termina com uma verificação e, quando mexe em produção, pede o seu "pode".
Nenhum valor secreto aparece neste documento; os segredos são gerados na hora e guardados só no Netlify,
no Supabase e no Vault.

## Visão geral
| Etapa | Onde | Mexe em produção? | Quem decide |
|---|---|---|---|
| 0. Decisões | — | não | Diego |
| 1. Subir o código do ContaOne | repositório | não | Diego |
| 2. Build do app do ContaOne | local | não | — |
| 3. Teste em homologação (recomendado) | ContaOne staging | só staging | Diego |
| 4. Banco do ContaOne | Supabase `hezebbjzxxaougfwgvqm` | **sim** | Diego (vê o SQL) |
| 5. Segredos e variáveis | Netlify, Supabase, Vault | **sim** | Diego |
| 6. Deploy do ContaOne | Netlify (manual) | **sim** | Diego |
| 7. Teste de ponta a ponta sem cobrança | CRM + ContaOne | leve | Diego |
| 8. Mês em paralelo (dezembro) | CRM | não (envio desligado) | gerente |
| 9. Ligar o envio | CRM | **sim** | Diego |

## Etapa 0 — Decisões que travam o resto
1. **Vencimento.** O CRM manda o vencimento calculado (dia de faturamento do contrato no mês do
   fechamento; sem dia, ou autorização depois dele, 10 dias após a autorização). O ContaOne hoje
   guarda esse valor como sugestão, mas a cobrança dele continua usando o dia do contrato do ContaOne.
   Opções: (a) **manter assim** no 2A e conferir os dois no mês em paralelo; (b) fazer a cobrança do
   ContaOne usar o vencimento do CRM (mexe na emissão; fica para uma etapa própria).
   *Recomendo (a).*
2. **Quem confere e cobra no ContaOne** quando a fatura chega (gerente da Garcia ou o financeiro).
3. **Id da empresa Garcia no ContaOne** (o `profileId` usado nos dados da empresa; aparece ao abrir a
   Garcia no app, em `financapme_perfis`). Necessário na etapa 5 (`CRM_FATURAS_PERFIL_ID`).
4. **Faturas do CRM apagadas à mão no ContaOne** ficam como "integrado" na fila e o CRM não é avisado.
   Aceitável no 2A (a regra é: não apagar, cancelar); confirme que a equipe sabe.

## Etapa 1 — Subir o código do ContaOne (sem publicar)
Situação encontrada: a linha ativa do ContaOne é a branch **`integracao-merge-20260923`**, com
**25 commits seus locais que não estão no GitHub**; `origin/master` está parado em 29/10. A branch
`feat/crm-fatura-entrada` nasceu da ativa. Enviá-la leva esses 25 commits junto.
Escolha uma:
- **A (recomendado):** você revisa e envia primeiro a branch ativa (`git push origin integracao-merge-20260923`),
  depois eu envio a `feat/crm-fatura-entrada` e abro o PR de uma para a outra (só 2 commits novos de mim).
- **B:** eu refaço a minha mudança em cima de `origin/master`/da linha que estiver em produção, só com
  os meus 2 commits. Exige conferir qual é a linha realmente implantada no Netlify antes.
Verificação: `git log --oneline origin/<base>..feat/crm-fatura-entrada` mostra só 2 commits (2a97d91, 617b91c).

## Etapa 2 — Build do app do ContaOne
O repositório **guarda o arquivo gerado** `contaone-deploy/app.js`; todo commit de `app.jsx` também altera ele.
Falta rodar o build e commitar. Nesta máquina faltam as dependências no ContaOne.
Comandos (eu rodo, na pasta da branch, sem publicar):
```powershell
cd C:\dev\contaone-crm-fatura\contaone-deploy
npm install          # só se não houver node_modules
npm run build:app
git add app.js ; git commit -m "build(app): inclui a fila de faturas do CRM"
```
Verificação: o build termina sem erro; `git diff --stat` mostra só `app.js` mudado; abrir o app local e
conferir que o Faturamento Jurídico carrega (a fila só liga com `faturamentoJuridicoAtivo`).

## Etapa 3 — Homologação (recomendado antes de produção)
O `netlify.toml` do ContaOne tem contexto `staging` e o código tem `ehHomologacao()`.
Se houver site de staging com banco de teste: aplicar a migration e as variáveis (etapas 4 e 5) lá primeiro e
rodar a etapa 7 com um cliente de teste. Se **não** houver staging, pule e faça a etapa 7 com um cliente
de teste em produção, **sem clicar "Cobrar"** (a fatura só fica na fila).

## Etapa 4 — Banco do ContaOne (produção, com o seu OK)
Arquivo: `supabase/migrations/20261124150000_crm_faturas_juridicas.sql` (aditiva: cria a tabela
`crm_faturas_juridicas`, liga RLS e não dá acesso a anon/authenticated). Regra do projeto: **eu mostro o
SQL e você diz "pode aplicar"**. Aplicação (projeto `hezebbjzxxaougfwgvqm`):
```powershell
npx supabase db query --remote=hezebbjzxxaougfwgvqm --file supabase\migrations\20261124150000_crm_faturas_juridicas.sql --yes
```
Verificação: `select count(*) from crm_faturas_juridicas;` devolve 0; `select relrowsecurity from pg_class where relname='crm_faturas_juridicas';` é verdadeiro.
Reversão: `drop table crm_faturas_juridicas;` (vazia, sem dependência).

## Etapa 5 — Segredos e variáveis (nada impresso; gerado e guardado direto)
Gere **um** segredo novo (32 bytes aleatórios, hexadecimal) e use o **mesmo valor** nos dois lados.
**ContaOne (Netlify do app, `0f4f9b72-22c3-428a-9c61-31d9eef0adbf`)**
| Variável | Valor |
|---|---|
| `CRM_FATURAS_SECRET` | o segredo gerado |
| `CRM_FATURAS_ORG_ID` | `eb2c1641-b38c-4104-b097-f74398c50f54` (id da Garcia no CRM) |
| `CRM_FATURAS_PERFIL_ID` | id da Garcia no ContaOne (decisão 3) |
**CRM (Supabase `rylbvqsjnmjohxvvzstm`)**
| Onde | Nome | Valor |
|---|---|---|
| Segredo da Edge Function | `CONTAONE_FATURAS_URL` | `https://app.contaone.com.br/.netlify/functions` |
| Segredo da Edge Function | `CONTAONE_FATURAS_SECRET` | o mesmo segredo gerado |
| Vault | `ciatos_legal_billing_send_url` | `https://rylbvqsjnmjohxvvzstm.supabase.co/functions/v1/crm-legal-billing-send` |
O segredo do worker (`ciatos_legal_billing_close_worker_secret`) **já existe** e é reaproveitado.
Verificação (não envia nada): chamar a função de status do ContaOne assinada com uma lista vazia deve
responder 200 com itens vazios; sem assinatura, 401. Script de teste (lê o segredo do ambiente):
```javascript
// node verificar.mjs   (defina CRM_FATURAS_SECRET e CRM_FATURAS_URL no ambiente)
import {createHmac} from 'node:crypto';
const ts=String(Math.floor(Date.now()/1000)),corpo=JSON.stringify({refs:[]});
const sig=createHmac('sha256',process.env.CRM_FATURAS_SECRET).update(ts+'.'+corpo).digest('hex');
const r=await fetch(process.env.CRM_FATURAS_URL+'/crm-fatura-status',{method:'POST',headers:{'content-type':'application/json','x-crm-timestamp':ts,'x-crm-signature':sig},body:corpo});
console.log(r.status,await r.text());
```
Reversão: apagar as variáveis (o ContaOne volta a responder 503 "não configurado" e o CRM volta a "skipped").

## Etapa 6 — Deploy do ContaOne (manual, 1 fase, com o seu OK)
Atenção do projeto: **um deploy sobe todas as funções**, não só as novas. Antes: conferir que o que está no
branch é o que você quer em produção (as 25 mudanças locais incluídas). Depois do deploy:
- as 3 funções novas respondem (`crm-fatura-entrada`, `crm-fatura-status`, `crm-faturas-fila`);
- o app abre normal e o Faturamento Jurídico mostra o selo "CRM" só em faturas vindas do CRM (ainda nenhuma).
Reversão: redeploy da versão anterior no Netlify.

## Etapa 7 — Teste de ponta a ponta sem cobrança
Objetivo: provar que a fatura chega ao ContaOne, aparece no Faturamento Jurídico e a situação volta ao CRM,
**sem emitir boleto ou nota**.
1. No CRM, escolher um **cliente de teste** (CNPJ/CPF cadastrado no ContaOne com e-mail) e uma fatura autorizada de valor pequeno.
2. Ligar o envio **só para o teste**: `update crm.legal_workspaces set contaone_send_enabled=true where organization_id='eb2c1641-b38c-4104-b097-f74398c50f54';`
   (no CRM o envio é por empresa; qualquer outra fatura autorizada seria enviada; por isso o teste é feito
   quando só existe a fatura de teste autorizada, ou antes de autorizar as demais.)
3. Em até 10 minutos a fatura vai a **Enviada ao ContaOne** no CRM; no ContaOne, abrir o app: a fatura aparece
   em Faturamento Jurídico (status "apurado", selo CRM). **Não clicar "Cobrar".**
4. Cancelar a fatura de teste no ContaOne e voltar `contaone_send_enabled=false`.
Verificações no CRM: situação da fatura muda para `SENT`; `crm.legal_billing_events` tem `SENT_TO_CONTAONE`.
Erros esperados e o que fazer: cliente não encontrado / sem e-mail → a fatura vira "Erro no Envio" com o motivo e
abre pendência; corrija o cadastro no ContaOne e use "Reenviar ao ContaOne".

## Etapa 8 — Mês em paralelo (Entrega 3, dezembro)
1. Em 1º/12 às 9h o CRM fecha novembro e a gerente (Graziela) recebe o e-mail para autorizar.
2. Com o envio **desligado**, ela confere cada fatura do CRM contra o processo atual (apuração manual no ContaOne)
   e autoriza. Nada sai.
3. A cobrança de novembro é feita **como hoje** no ContaOne.
4. Registrar diferenças (valor, processos, horas, vencimento). Só passa para a etapa 9 com diferença zero ou explicada.

## Etapa 9 — Ligar o envio
`update crm.legal_workspaces set contaone_send_enabled=true where organization_id='eb2c1641-b38c-4104-b097-f74398c50f54';`
A partir daí, toda fatura **autorizada** segue ao ContaOne em até 10 minutos e a gerente cobra lá. Acompanhar a
primeira rodada (fechamento de dezembro, 1º/01) com a gerente.
**Desligar a qualquer momento:** `... set contaone_send_enabled=false ...` (o que já foi enviado fica no
ContaOne; o que estava na fila do CRM para de sair).

## Riscos e cuidados
- Enviar fatura duas vezes é seguro (idempotente pela referência); valor diferente na mesma referência é recusado (409).
- Fatura que já chegou ao ContaOne **não** pode ser reenviada pelo CRM (evita cobrança dupla).
- Cancelar no ContaOne volta a fatura do CRM para "Erro no Envio" com o motivo e abre pendência.
- O app do ContaOne só puxa a fila quando alguém abre o Financeiro (a cada ~3 min com a tela aberta).
- Antes de qualquer etapa de produção do ContaOne: `git fetch` e conferir se outro notebook mexeu na mesma branch.
