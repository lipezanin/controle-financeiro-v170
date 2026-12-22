/** Sessão Supabase (preenchida na etapa de auth). Sem JWT de usuário o flush fica pending. */

const CHAVE = "cf-supabase-sessao";

export type SessaoSupabase = {
  accessToken: string;
  refreshToken?: string;
  userId: string;
  email?: string;
  expiresAt?: number;
};

let memoria: SessaoSupabase | null = null;
let portaMemoria = false;

export function lerSessaoSupabase(): SessaoSupabase | null {
  if (typeof window === "undefined") return memoria;
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) {
      const s = JSON.parse(bruto) as SessaoSupabase;
      if (s?.accessToken && s.userId) {
        memoria = s;
        return s;
      }
    }
  } catch {
    /* o navegador da conversa pode bloquear o armazenamento */
  }
  return memoria;
}

export function sessaoValida(): SessaoSupabase | null {
  const s = lerSessaoSupabase();
  if (!s) return null;
  if (s.expiresAt && s.expiresAt * 1000 < Date.now() + 15_000) return null;
  return s;
}

export const CHAVE_PORTA = "cf-porta";

export function portaLiberada(): boolean {
  if (typeof window === "undefined") return false;
  let marcada = portaMemoria;
  try {
    if (sessionStorage.getItem(CHAVE_PORTA) === "1") marcada = true;
  } catch {
    /* segue o marcador em memória */
  }
  return marcada && !!lerSessaoSupabase();
}

export function marcarPortaAberta(): void {
  portaMemoria = true;
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(CHAVE_PORTA, "1");
  } catch {
    /* sessão da janela pode estar bloqueada */
  }
  window.dispatchEvent(new Event("cf-sessao"));
}

export function gravarSessaoSupabase(s: SessaoSupabase | null): void {
  if (!s) {
    memoria = null;
    portaMemoria = false;
  } else {
    memoria = s;
  }
  if (typeof window === "undefined") return;
  try {
    if (!s) {
      localStorage.removeItem(CHAVE);
      sessionStorage.removeItem(CHAVE_PORTA);
    } else localStorage.setItem(CHAVE, JSON.stringify(s));
  } catch {
    /* navegador da conversa pode bloquear o armazenamento */
  }
  window.dispatchEvent(new Event("cf-sessao"));
}

export function idDispositivo(): string {
  if (typeof window === "undefined") return "servidor";
  const k = "cf-device-id";
  let id = localStorage.getItem(k);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(k, id);
  }
  return id;
}
