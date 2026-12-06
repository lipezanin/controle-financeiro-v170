/**
 * Alvo de cada categoria sobre 100% da carteira de investimentos.
 * Imóvel fica de fora: o total é só o que está investido.
 */

import { consultar, executar, getDb, salvarDb } from "@/lib/financeiro/db";

export const CATEGORIAS_CARTEIRA = [
  "Ações",
  "Fundos Imobiliários",
  "ETF's Nacionais",
  "BDR",
  "Renda Fixa",
  "Fundos de Investimento",
  "Previdência Privada",
  "Stocks",
  "ETF's USA",
  "Reits",
  "Bonds - Renda Fixa",
  "Treasuries - Renda Fixa",
];

export type LinhaAlocacao = {
  categoria: string;
  valor: number;
  atualPct: number;
  alvoPct: number;
};

export async function lerAlvosAlocacao(): Promise<Map<string, number>> {
  const db = await getDb();
  const mapa = new Map<string, number>();
  for (const r of consultar(db, `SELECT categoria, alvo FROM alocacao_alvo WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at,'')) = ''`)) {
    const nome = String(r.categoria ?? "").trim();
    const alvo = Number(r.alvo);
    if (nome && Number.isFinite(alvo)) mapa.set(nome, alvo);
  }
  if (mapa.size === 0) {
    for (const r of consultar(
      db,
      `SELECT categoria, alvo FROM metas WHERE metrica = 'peso_categoria' AND categoria IS NOT NULL`,
    )) {
      const nome = String(r.categoria ?? "").trim();
      const alvo = Number(r.alvo);
      if (nome && alvo > 0) mapa.set(nome, alvo);
    }
  }
  return mapa;
}

export async function salvarAlvoAlocacao(categoria: string, alvoPct: number): Promise<void> {
  const nome = categoria.trim();
  if (!nome) return;
  const db = await getDb();
  const alvo = Math.round(alvoPct * 100) / 100;
  if (alvo <= 0) {
    executar(
      db,
      `UPDATE alocacao_alvo SET alvo = 0, deleted_at = ?, sync_status = 'pending', updated_at = ? WHERE categoria = ?`,
      [new Date().toISOString(), new Date().toISOString(), nome],
    );
  } else {
    executar(
      db,
      `INSERT INTO alocacao_alvo (categoria, alvo, sync_status, deleted_at, updated_at) VALUES (?, ?, 'pending', NULL, ?)
       ON CONFLICT(categoria) DO UPDATE SET alvo = excluded.alvo, sync_status = 'pending', deleted_at = NULL, updated_at = excluded.updated_at`,
      [nome, alvo, new Date().toISOString()],
    );
  }
  await salvarDb();
}

export function montarAlocacao(
  grupos: { grupo: string; valor: number }[],
  alvos: Map<string, number>,
): { linhas: LinhaAlocacao[]; total: number; somaAlvos: number } {
  const base = grupos.filter((g) => g.grupo && g.grupo !== "Imóveis" && g.valor > 0);
  const total = base.reduce((s, g) => s + g.valor, 0);
  const nomes = new Set<string>([...CATEGORIAS_CARTEIRA, ...base.map((g) => g.grupo), ...alvos.keys()]);
  nomes.delete("Imóveis");
  const ordem = new Map(CATEGORIAS_CARTEIRA.map((nome, i) => [nome, i]));
  const linhas = [...nomes]
    .map((categoria) => {
      const valor = base.find((g) => g.grupo === categoria)?.valor ?? 0;
      return {
        categoria,
        valor,
        atualPct: total > 0 ? (valor / total) * 100 : 0,
        alvoPct: alvos.get(categoria) ?? 0,
      };
    })
    .sort(
      (a, b) =>
        (ordem.get(a.categoria) ?? 100) - (ordem.get(b.categoria) ?? 100) ||
        a.categoria.localeCompare(b.categoria, "pt-BR"),
    );
  const somaAlvos = linhas.reduce((s, l) => s + l.alvoPct, 0);
  return { linhas, total, somaAlvos };
}
