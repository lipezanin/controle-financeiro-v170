/**
 * Credenciais públicas do projeto Supabase (espelho / backup).
 * Somente URL + anon. Nunca service_role neste módulo.
 */

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  "https://hikgutvdbtckxggblpab.supabase.co";

export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhpa2d1dHZkYnRja3hnZ2JscGFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MjY0NTEsImV4cCI6MjExMTQwMjQ1MX0.SxzdSt0kHrNgwoHxy-EwR8gd_mdcu4_lb8vgLYTyINQ";

export const SUPABASE_REST = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;

export function cabecalhosAnon(): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
  };
}
