-- Cadastro de impressoras pelo painel (auditoria 30/12, seção 14): acaba a dependência de SQL.
--
-- NAO APLICADA. Só entra no ar com a aprovação do Diego.
--
-- Hoje a tabela `impressoras` só aceita escrita do administrador da plataforma (política
-- "impressoras: escrita admin"), então cadastrar uma impressora exigia SQL. Em vez de abrir a tabela,
-- estas funções fazem o cadastro com as regras certas:
--   * quem pode: administrador da plataforma OU master da própria unidade;
--   * o token do dispositivo (que o agente de impressão usa em fila-impressao e impressao-concluida)
--     é gerado AQUI, só o hash SHA-256 é guardado e o token aparece UMA vez, na resposta;
--   * toda operação grava em audit_logs.
-- Não altera dado existente, nem políticas, nem a tabela. Compatível com as Edge Functions atuais
-- (elas comparam sha256 em hexadecimal com impressoras.device_token_hash).
--
-- DESFAZER:
--   drop function public.impressora_cadastrar(text, text, text);
--   drop function public.impressora_atualizar(text, text, text, boolean);
--   drop function public.impressora_novo_token(text);

create or replace function public.impressora_pode_gerir(p_unidade_id text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_platform_admin() or exists (
    select 1 from public.unidade_members m
    where m.user_id = auth.uid() and m.unidade_id = p_unidade_id and m.role = 'master'
  );
$$;

create or replace function public.impressora_cadastrar(p_unidade_id text, p_nome text, p_modelo text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_id text := 'imp_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_token text := encode(gen_random_bytes(24), 'hex');
  v_nome text := btrim(coalesce(p_nome, ''));
begin
  if auth.uid() is null or not public.impressora_pode_gerir(p_unidade_id) then
    raise exception 'Sem permissão para cadastrar impressoras nesta unidade.' using errcode = '42501';
  end if;
  if length(v_nome) < 2 or length(v_nome) > 80 then
    raise exception 'Informe o nome da impressora (2 a 80 caracteres).' using errcode = '22023';
  end if;
  if exists (select 1 from public.impressoras where unidade_id = p_unidade_id and lower(nome) = lower(v_nome) and ativo) then
    raise exception 'Já existe uma impressora ativa com esse nome nesta unidade.' using errcode = '23505';
  end if;
  insert into public.impressoras (id, unidade_id, nome, modelo, device_token_hash, ativo)
  values (v_id, p_unidade_id, v_nome, nullif(btrim(coalesce(p_modelo, '')), ''), encode(digest(v_token, 'sha256'), 'hex'), true);
  insert into public.audit_logs (unidade_id, ator_id, ator_email, acao, entidade, entidade_id, detalhe)
  values (p_unidade_id, auth.uid(), lower(auth.jwt() ->> 'email'), 'impressora.cadastrada', 'impressora', v_id,
          jsonb_build_object('nome', v_nome, 'modelo', nullif(btrim(coalesce(p_modelo, '')), '')));
  return jsonb_build_object('id', v_id, 'token', v_token);   -- o token só existe nesta resposta
end;
$$;

create or replace function public.impressora_atualizar(p_id text, p_nome text, p_modelo text, p_ativo boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_imp public.impressoras;
  v_nome text := btrim(coalesce(p_nome, ''));
begin
  select * into v_imp from public.impressoras where id = p_id;
  if not found then raise exception 'Impressora não encontrada.' using errcode = 'P0002'; end if;
  if auth.uid() is null or not public.impressora_pode_gerir(v_imp.unidade_id) then
    raise exception 'Sem permissão para alterar esta impressora.' using errcode = '42501';
  end if;
  if length(v_nome) < 2 or length(v_nome) > 80 then
    raise exception 'Informe o nome da impressora (2 a 80 caracteres).' using errcode = '22023';
  end if;
  update public.impressoras set nome = v_nome, modelo = nullif(btrim(coalesce(p_modelo, '')), ''), ativo = coalesce(p_ativo, ativo) where id = p_id;
  insert into public.audit_logs (unidade_id, ator_id, ator_email, acao, entidade, entidade_id, detalhe)
  values (v_imp.unidade_id, auth.uid(), lower(auth.jwt() ->> 'email'), 'impressora.alterada', 'impressora', p_id,
          jsonb_build_object('nome', v_nome, 'ativo', coalesce(p_ativo, v_imp.ativo), 'nome_anterior', v_imp.nome, 'ativo_anterior', v_imp.ativo));
end;
$$;

create or replace function public.impressora_novo_token(p_id text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_imp public.impressoras;
  v_token text := encode(gen_random_bytes(24), 'hex');
begin
  select * into v_imp from public.impressoras where id = p_id;
  if not found then raise exception 'Impressora não encontrada.' using errcode = 'P0002'; end if;
  if auth.uid() is null or not public.impressora_pode_gerir(v_imp.unidade_id) then
    raise exception 'Sem permissão para alterar esta impressora.' using errcode = '42501';
  end if;
  update public.impressoras set device_token_hash = encode(digest(v_token, 'sha256'), 'hex') where id = p_id;
  insert into public.audit_logs (unidade_id, ator_id, ator_email, acao, entidade, entidade_id, detalhe)
  values (v_imp.unidade_id, auth.uid(), lower(auth.jwt() ->> 'email'), 'impressora.token_renovado', 'impressora', p_id,
          jsonb_build_object('nome', v_imp.nome));
  return jsonb_build_object('id', p_id, 'token', v_token);   -- o token antigo deixa de funcionar
end;
$$;

revoke all on function public.impressora_pode_gerir(text) from public, anon;
revoke all on function public.impressora_cadastrar(text, text, text) from public, anon;
revoke all on function public.impressora_atualizar(text, text, text, boolean) from public, anon;
revoke all on function public.impressora_novo_token(text) from public, anon;
grant execute on function public.impressora_pode_gerir(text) to authenticated;
grant execute on function public.impressora_cadastrar(text, text, text) to authenticated;
grant execute on function public.impressora_atualizar(text, text, text, boolean) to authenticated;
grant execute on function public.impressora_novo_token(text) to authenticated;
