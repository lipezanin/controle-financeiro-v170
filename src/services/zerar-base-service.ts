/**
 * Na primeira abertura da 2.0.021 apaga o SQLite deste navegador e o espelho
 * do usuário no Supabase. Uma vez só. O marcador fica fora do banco, no
 * localStorage, para o sync não repor o que acabou de ser apagado.
 */

import { apagarArquivoLocal } from "@/lib/financeiro/db";
import { sessaoValida } from "@/lib/supabase/sessao";
import { apagarEspelhoDoUsuario } from "@/services/sync-service";

const VERSAO = "2.0.021";
const FEITO = "cf-base-zerada";
const NUVEM = "cf-nuvem-a-zerar";

export function registrarResetManual(nuvemAindaPendente: boolean): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(FEITO, VERSAO);
  if (nuvemAindaPendente) localStorage.setItem(NUVEM, "1");
  else localStorage.removeItem(NUVEM);
}

export async function zerarBasesNaAbertura(): Promise<void> {
  if (typeof window === "undefined") return;
  const localPronto = localStorage.getItem(FEITO) === VERSAO;
  const nuvemPendente = localStorage.getItem(NUVEM) === "1";
  if (localPronto && !nuvemPendente) return;

  if (!localPronto) {
    await apagarArquivoLocal();
    localStorage.setItem(FEITO, VERSAO);
    localStorage.setItem(NUVEM, "1");
  }

  if (localStorage.getItem(NUVEM) !== "1") return;
  if (!sessaoValida()) return;
  const limpou = await apagarEspelhoDoUsuario();
  if (limpou) localStorage.removeItem(NUVEM);
}
