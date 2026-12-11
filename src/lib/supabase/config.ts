/**
 * Credenciais públicas do espelho. O ambiente da conversa ainda injeta o
 * projeto antigo (wnhytbojvaiamlofkaoe), que foi apagado. Ignoramos essa
 * variável: ela faz o celular responder "Load failed".
 * No preview a chamada fica no mesmo endereço. O Windows fala direto.
 */

const PROJETO = "https://hikgutvdbtckxggblpab.supabase.co";

export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhpa2d1dHZkYnRja3hnZ2JscGFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MjY0NTEsImV4cCI6MjExMTQwMjQ1MX0.SxzdSt0kHrNgwoHxy-EwR8gd_mdcu4_lb8vgLYTyINQ";

export const SUPABASE_URL = import.meta.env.DEV ? "/espelho-supabase" : PROJETO;

export const SUPABASE_REST = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;

export function cabecalhosAnon(): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
  };
}
