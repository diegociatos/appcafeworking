// ============================================================================
// notificacoesApi — avisos por e-mail ao cliente disparados pela equipe.
//   enviar(...)      → Edge Function enviar-email (confere papel, preferência e
//                      grava o status real em `notificacoes`). Nunca lança.
//   listar(unidade)  → histórico real da unidade (RLS: equipe da unidade).
// ============================================================================

import { supabaseConfigured, getAccessToken } from "./supabaseAuth.js";
import { erroDaResposta, MSG } from "./erros.js";

const URL_SUPA = import.meta.env?.VITE_SUPABASE_URL || "";
const ANON = import.meta.env?.VITE_SUPABASE_ANON_KEY || "";

export const notificacoesApi = {
  configured: supabaseConfigured,

  /** → { enviado: boolean, ignorado?: boolean, erro?: string } */
  enviar: async ({ unidade_id, evento, email, cliente, dados, sem_copias = false }) => {
    try {
      const token = await getAccessToken();
      if (!token) return { enviado: false, erro: MSG.sessao };
      const res = await fetch(`${URL_SUPA}/functions/v1/enviar-email`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: ANON, authorization: `Bearer ${token}` },
        body: JSON.stringify({ unidade_id, evento, email, cliente, dados, sem_copias }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.ignorado) return { enviado: false, ignorado: true };
      if (!res.ok) return { enviado: false, erro: erroDaResposta(res.status, data, "enviar-email").message };
      return { enviado: !!data?.enviado };
    } catch (e) {
      console.warn("[enviar-email] rede", e);
      return { enviado: false, erro: MSG.semConexao };
    }
  },

  /** Reprocessa uma notificação que falhou (a função recusa o que já foi enviado e reserva a falha
   *  numa só atualização, então dois cliques não mandam dois e-mails).
   *  → { enviado, jaProcessado?, motivo?, erro? } */
  reenviar: async (notificacaoId) => {
    try {
      const token = await getAccessToken();
      if (!token) return { enviado: false, erro: MSG.sessao };
      const res = await fetch(`${URL_SUPA}/functions/v1/enviar-email`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: ANON, authorization: `Bearer ${token}` },
        body: JSON.stringify({ notificacao_id: notificacaoId }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.jaProcessado) return { enviado: false, jaProcessado: true, motivo: data.motivo || "Este aviso já foi processado." };
      if (!res.ok) return { enviado: false, erro: data?.notificacao?.erro || erroDaResposta(res.status, data, "enviar-email").message };
      return { enviado: !!data?.enviado };
    } catch (e) {
      console.warn("[enviar-email] reenvio", e);
      return { enviado: false, erro: MSG.semConexao };
    }
  },

  /** status: "erro" busca só as falhas (a lista geral corta nas 200 mais recentes e esconde as antigas). */
  listarDetalhado: async (unidadeId, limite = 50, eventos = [], status = "") => {
    if (!supabaseConfigured || !unidadeId) return { itens: [], erro: "Conecte o Supabase para consultar os envios." };
    const token = await getAccessToken();
    if (!token) return { itens: [], erro: MSG.sessao };
    const filtroEventos = eventos.length ? `&evento=in.(${eventos.filter((e) => /^[a-z_]+$/.test(e)).join(",")})` : "";
    const filtroStatus = /^[a-z_]+$/.test(status) ? `&status=eq.${status}` : "";
    const res = await fetch(
      `${URL_SUPA}/rest/v1/notificacoes?select=id,cliente_nome,destinatario,evento,assunto,status,erro,dados,created_at,sent_at,opened_at,confirmed_at&unidade_id=eq.${encodeURIComponent(unidadeId)}${filtroEventos}${filtroStatus}&order=created_at.desc&limit=${limite}`,
      { headers: { apikey: ANON, authorization: `Bearer ${token}` } },
    ).catch(() => null);
    if (!res?.ok) return { itens: [], erro: res ? "Não foi possível consultar os envios agora." : MSG.semConexao };
    return { itens: (await res.json().catch(() => [])) || [], erro: "" };
  },
  listar: async (unidadeId, limite = 50) => (await notificacoesApi.listarDetalhado(unidadeId, limite)).itens,
};
