# Financeiro do CafeWorking com as funções do ContaOne

Aprovado pelo Diego em 17/12/2026.

## Por quê

O financeiro não gostou do layout do app. O pedido: o menu e as funções do
financeiro como no ContaOne.

## Combinado

- O menu do financeiro muda para todos os perfis que o veem.
- As cores do CafeWorking **não** mudam.
- Nada do que o CafeWorking tem a mais é removido.
- ContaOne é só referência funcional. Nenhum código, banco ou infra em comum.
- Nada é publicado antes de o Diego ver funcionando.

## Abordagens

1. Copiar as telas do ContaOne: rápido de descrever, mas são dois apps
   diferentes, e apagaria o que o CafeWorking tem a mais.
2. Refazer o Financeiro inteiro de uma vez: uma entrega só, grande, sem nada
   para o financeiro usar até o fim.
3. **Escolhida:** reorganizar o menu e fechar as diferenças em quatro etapas,
   cada uma mostrada antes de publicar.

## Etapas

1. Menu novo + aba **Faturamento CafeWorking**.
2. Dia a dia: Pagar/Receber, Fluxo de Caixa, Inadimplência, Transferências,
   Fornecedores, PDF da nota. Junto: fechar o acesso da recepção aos
   lançamentos em `app_state` (hoje a policy é `is_unidade_staff`, leitura e
   escrita).
3. Relatórios: DRE completa, DFC, Indicadores, Previsão, Fora da DRE, Importar DRE.
4. Restante: Contratos (IPCA, rescisão), extrato OFX, Aplicações, Comissões,
   Fechamento de mês.

Fora por enquanto: Open Finance e Consultoria IA (serviço pago de terceiros).

## Etapa 1

### Menu

Telas do financeiro ficam à vista no menu lateral (hoje só aparecem depois de
clicar em "Financeiro"), com sigla de duas letras e grupos recolhíveis:

- sem cabeçalho: Visão Geral, DRE, Fluxo de Caixa, Controladoria, Provisão, Pendências
- Recebimentos: Faturamento CafeWorking, Contas a Receber, Contratos, Central de
  Cobranças, Inadimplência, Boletos, Cobranças (cartão/PIX), Clientes
- Pagamentos: Contas a Pagar
- Notas Fiscais: Notas Fiscais
- Conferência: Conciliação bancária, Recebimentos por cliente, Recebimentos
  online, Confirmações de e-mail, Meus repasses (só unidade parceira)
- Cadastros: Bancos, Categorias, Anexos, Lixeira
- Os demais itens do app seguem nos grupos atuais.

Permissões não mudam: quem não via uma tela continua sem ver. O menu do cliente
não muda.

### Aba Faturamento CafeWorking

- Filtros: mês (por vencimento ou por emissão), unidade ativa, situação, busca
  por cliente.
- Cartões clicáveis: Faturado, Recebido, Em aberto, Vencido, Não receberam.
- Linha por título faturado: cliente, valor, vencimento, forma, e-mail do
  boleto (não enviado / falhou / enviado / abriu / confirmou), pagamento, nota.
- Ações: reenviar o boleto, abrir o PDF, cobrar por WhatsApp, exportar Excel.
- Contratos ativos sem faturamento no mês aparecem em aviso próprio.
- O reenvio é sempre um clique de uma pessoa, um título por vez. Nada é
  reenviado automaticamente.

## A cargo de quem implementa

Nomes de componentes, divisão de arquivos, como cruzar boleto x e-mail
enviado, textos de estado vazio.
