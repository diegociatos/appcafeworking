-- Marca de TESTE (QA) nas cobrancas do Asaas.
--
-- Cobranca criada para teste ficou misturada as reais (sem nenhuma marca, so pelo
-- texto). Esta coluna deixa marcar e isolar: o app tira cobranca marcada de toda
-- soma, da inadimplencia e da Central de Cobrancas. A marca NAO apaga nem esconde
-- o registro (a tela Cobrancas continua listando), so o isola dos indicadores.
--
-- Aditiva e segura: coluna nova, default false, nada e reescrito. Sem RLS nova:
-- as politicas atuais da tabela valem para a coluna.
-- NAO aplicada em producao: aguarda aprovacao. Marcar os registros existentes e
-- um passo a parte (lista revisada antes).

alter table public.cobrancas
  add column if not exists eh_teste boolean not null default false;

comment on column public.cobrancas.eh_teste is
  'true = cobranca de teste (QA): fora dos indicadores e da inadimplencia. Nao apaga nada.';
