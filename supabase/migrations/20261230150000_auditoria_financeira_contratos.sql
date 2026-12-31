-- Auditoria no servidor para dinheiro, contratos, planos e contas (auditoria 30/12, seção 16).
--
-- NAO APLICADA. Só entra no ar com a aprovação do Diego.
--
-- Hoje criar, alterar ou excluir lançamento, contrato, plano ou conta bancária não deixa rastro no
-- servidor: só o histórico dentro do próprio registro, que quem edita pelo app pode refazer. Este
-- gatilho grava em audit_logs (append-only) QUEM mudou, QUANDO, o que mudou e o valor ANTES e DEPOIS.
--
-- Regras de segurança:
--  * só ACRESCENTA: tabela nova não é criada, nenhum dado é alterado ou apagado, políticas intactas;
--  * só registra campos que importam (lista abaixo), então ajuste técnico/normalização do app não
--    vira ruído; atualização sem mudança nesses campos não gera registro;
--  * lançamento criado por importação de planilha ou por reserva NÃO gera registro de criação
--    (seriam milhares de linhas; a reserva já tem trilha própria);
--  * chamadas sem usuário (Edge Functions com service_role) não são registradas aqui: elas já gravam
--    a própria auditoria;
--  * o gatilho nunca barra a gravação: qualquer erro dentro dele é engolido (a operação segue).
--
-- DESFAZER:  drop trigger app_state_auditar on public.app_state;
--            drop function public.app_state_auditar(); drop function public.audit_valor_curto(jsonb);

create or replace function public.audit_valor_curto(v jsonb) returns jsonb
language sql immutable as $$
  select case when v is null then null
              when length(v::text) > 300 then to_jsonb('[conteúdo longo]'::text)
              else v end;
$$;

create or replace function public.app_state_auditar() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_ent text := coalesce(new.entity, old.entity);
  v_rot text;
  v_campos text[];
  v_old jsonb;
  v_new jsonb;
  v_doc jsonb;
  v_acao text;
  v_mud jsonb := '[]'::jsonb;
  v_det jsonb;
  k text;
begin
  begin
    if auth.uid() is null then return null; end if;

    select r, c into v_rot, v_campos from (values
      ('lancamentos', 'lancamento', array['tipo','valor','status','data','dataVencimento','dataPagamento','dataCompetencia','categoria','subcategoria','descricao','contaId','clienteId','clienteNome','contratoId','fornecedorId','boletoId','conciliadoCom','conciliadoEm','excluido']),
      ('contratos', 'contrato', array['status','valorMensal','meses','periodicidade','plano','planoId','cliente','clienteId','dataInicio','dataFim','diaVencimento','renovadoEm','bankAccountId','itens']),
      ('planos', 'plano', array['nome','preco','ativo','recorrencia','venderNoSite','sobConsulta','categoria']),
      ('contas', 'conta_bancaria', array['banco','tipo','saldo'])
    ) t(e, r, c) where e = v_ent;
    if v_rot is null then return null; end if;

    v_old := case when tg_op in ('UPDATE','DELETE') then old.doc end;
    v_new := case when tg_op in ('INSERT','UPDATE') then new.doc end;
    v_doc := coalesce(v_new, v_old);

    if tg_op = 'INSERT' then
      if v_ent = 'lancamentos' and coalesce(v_new->>'origem','') in ('importacao','reserva') then return null; end if;
      v_acao := v_rot || '.criado';
    elsif tg_op = 'DELETE' then
      v_acao := v_rot || '.excluido_definitivo';
    else
      if v_old is not distinct from v_new then return null; end if;
      if v_ent = 'lancamentos' and (v_new->'excluido') = 'true'::jsonb and coalesce(v_old->'excluido','false'::jsonb) <> 'true'::jsonb then
        v_acao := v_rot || '.enviado_lixeira';
        v_mud := jsonb_build_array(jsonb_build_object('campo','motivo','antes',null,'depois',public.audit_valor_curto(v_new->'excluidoMotivo')));
      elsif v_ent = 'lancamentos' and (v_old->'excluido') = 'true'::jsonb and coalesce(v_new->'excluido','false'::jsonb) <> 'true'::jsonb then
        v_acao := v_rot || '.restaurado';
      else
        v_acao := v_rot || '.alterado';
        foreach k in array v_campos loop
          if (v_old->k) is distinct from (v_new->k) then
            v_mud := v_mud || jsonb_build_array(jsonb_build_object('campo', k, 'antes', public.audit_valor_curto(v_old->k), 'depois', public.audit_valor_curto(v_new->k)));
          end if;
        end loop;
        if jsonb_array_length(v_mud) = 0 then return null; end if;
      end if;
    end if;

    v_det := jsonb_strip_nulls(jsonb_build_object(
      'resumo', coalesce(v_doc->>'descricao', v_doc->>'nome', v_doc->>'cliente', v_doc->>'banco'),
      'cliente_nome', coalesce(v_doc->>'clienteNome', v_doc->>'cliente'),
      'valor', coalesce(v_doc->'valor', v_doc->'valorMensal', v_doc->'preco'),
      'registro_id', coalesce(new.item_id, old.item_id)
    ));
    if jsonb_array_length(v_mud) > 0 then v_det := v_det || jsonb_build_object('mudancas', v_mud); end if;

    insert into public.audit_logs (unidade_id, ator_id, ator_email, acao, entidade, entidade_id, detalhe)
    values (coalesce(new.unidade_id, old.unidade_id), auth.uid(), lower(auth.jwt() ->> 'email'), v_acao, v_rot, coalesce(new.item_id, old.item_id), v_det);
  exception when others then
    null; -- auditoria nunca pode impedir a gravação do dado
  end;
  return null;
end;
$$;

drop trigger if exists app_state_auditar on public.app_state;
create trigger app_state_auditar after insert or update or delete on public.app_state
  for each row execute function public.app_state_auditar();