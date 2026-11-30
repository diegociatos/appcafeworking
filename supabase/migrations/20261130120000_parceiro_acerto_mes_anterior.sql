-- ============================================================================
-- Acerto da Taxa de Parceria do MÊS FECHADO ANTERIOR (a aplicar no repasse atual)
--
-- Espelha parceiro_indicadores(), mas limita a janela ao mês civil anterior
-- [1º dia do mês passado, 1º dia do mês atual), em America/Sao_Paulo, pela DATA
-- DO PAGAMENTO (regime de caixa). Devolve, por conta parceira:
--   receita_mes        = Σ valor_bruto das cobranças pagas no mês anterior
--   parte_parceiro_mes = Σ valor_parceiro no mesmo período
-- O frontend calcula o acerto progressivo (src/lib/taxaParceria.js):
--   retido_cafeworking = receita_mes − parte_parceiro_mes
--   acerto = retido − taxa_progressiva_devida  (>0 crédito ao parceiro)
--
-- Só-leitura, security definer, restrita ao admin da plataforma — mesma trava
-- de parceiro_indicadores().
-- ============================================================================

create or replace function public.parceiro_acerto_mes_anterior()
returns table (
  conta_id            text,
  nome                text,
  parceiro_status     text,
  receita_mes         numeric,
  parte_parceiro_mes  numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_fim    date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date; -- 1º dia do mês atual
  v_inicio date := (v_fim - interval '1 month')::date;                                   -- 1º dia do mês anterior
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') and not public.is_platform_admin() then
    raise exception 'SO_ADMIN: os indicadores da rede são do administrador da plataforma';
  end if;

  return query
  select
    c.id,
    c.nome,
    c.parceiro_status,
    coalesce((select sum(cb.valor_bruto) from public.cobrancas cb
      where cb.parceiro_conta_id = c.id and cb.status = 'pago'
        and (coalesce(cb.pago_em, cb.created_at) at time zone 'America/Sao_Paulo')::date >= v_inicio
        and (coalesce(cb.pago_em, cb.created_at) at time zone 'America/Sao_Paulo')::date <  v_fim), 0),
    coalesce((select sum(cb.valor_parceiro) from public.cobrancas cb
      where cb.parceiro_conta_id = c.id and cb.status = 'pago'
        and (coalesce(cb.pago_em, cb.created_at) at time zone 'America/Sao_Paulo')::date >= v_inicio
        and (coalesce(cb.pago_em, cb.created_at) at time zone 'America/Sao_Paulo')::date <  v_fim), 0)
  from public.contas c
  where c.tipo = 'parceiro'
  order by c.nome;
end $$;

revoke all on function public.parceiro_acerto_mes_anterior() from public, anon;
grant execute on function public.parceiro_acerto_mes_anterior() to authenticated, service_role;
