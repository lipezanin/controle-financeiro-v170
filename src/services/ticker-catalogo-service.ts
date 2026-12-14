import { consultar, executar, getDb, salvarDb } from "@/lib/financeiro/db";

export type HitTicker = { symbol: string; nome: string; categoria: string };

function categoriaDe(symbol: string, quoteType: string): string {
  const s = symbol.toUpperCase();
  const br = s.endsWith(".SA");
  const base = s.replace(/\.SA$/, "");
  if (quoteType === "ETF") return br ? "ETF Brasil" : "ETF USA";
  if (br && /11$/.test(base)) return "Fundos Imobiliários";
  if (br && /(32|33|34|35|39)$/.test(base)) return "BDR";
  if (quoteType === "MUTUALFUND" || quoteType === "FUND") return "Fundos de Investimento";
  if (/REIT/i.test(quoteType)) return "Reits";
  if (br) return "Ações";
  return "Stocks";
}

export async function tickerExiste(simbolo: string): Promise<boolean> {
  const s = simbolo.trim().toUpperCase();
  if (s.length < 2) return false;
  const hits = await buscarTickers(s);
  return hits.some((h) => {
    const sym = h.symbol.toUpperCase();
    return sym === s || sym === `${s}.SA` || sym.replace(/\.SA$/, "") === s;
  });
}

export async function buscarTickers(q: string): Promise<HitTicker[]> {
  const termo = q.trim();
  if (termo.length < 2) return [];
  const db = await getDb();
  const like = `${termo.toUpperCase()}%`;
  const locais = consultar(
    db,
    `SELECT simbolo, nome, categoria FROM tickers_catalogo
     WHERE simbolo LIKE ? OR UPPER(nome) LIKE ?
     ORDER BY simbolo LIMIT 8`,
    [like, `%${termo.toUpperCase()}%`],
  ).map((r) => ({
    symbol: String(r.simbolo),
    nome: String(r.nome ?? r.simbolo),
    categoria: String(r.categoria),
  }));

  let remotos: HitTicker[] = [];
  try {
    const r = await fetch(`/proxy/busca?q=${encodeURIComponent(termo)}`);
    const j = (await r.json()) as {
      quotes?: { symbol?: string; shortname?: string; longname?: string; quoteType?: string }[];
    };
    remotos = (j.quotes ?? [])
      .filter((x) => x.symbol)
      .slice(0, 12)
      .map((x) => ({
        symbol: String(x.symbol).replace(/\.SA$/i, ""),
        nome: String(x.shortname || x.longname || x.symbol),
        categoria: categoriaDe(String(x.symbol), String(x.quoteType ?? "")),
      }));
    for (const h of remotos) {
      executar(
        db,
        `INSERT INTO tickers_catalogo (simbolo, nome, categoria, atualizado_em)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(simbolo) DO UPDATE SET nome = excluded.nome, categoria = excluded.categoria, atualizado_em = excluded.atualizado_em`,
        [h.symbol, h.nome, h.categoria, new Date().toISOString()],
      );
    }
    if (remotos.length) await salvarDb({ copia: false });
  } catch {
    /* catálogo local continua */
  }

  const visto = new Set<string>();
  const out: HitTicker[] = [];
  for (const h of [...remotos, ...locais]) {
    const k = h.symbol.toUpperCase();
    if (visto.has(k)) continue;
    visto.add(k);
    out.push(h);
    if (out.length >= 8) break;
  }
  return out;
}

/** Baixa a lista pública (Nasdaq completa + pregão B3) uma vez por dia. */
export async function alimentarCatalogo(): Promise<number> {
  const db = await getDb();
  const marca = consultar(db, `SELECT valor FROM configuracoes WHERE chave = 'catalogo_tickers_em'`)[0];
  const atual = Number(consultar(db, `SELECT COUNT(*) AS n FROM tickers_catalogo`)[0]?.n ?? 0);
  const hoje = new Date().toISOString().slice(0, 10);
  if (atual > 8000 && String(marca?.valor ?? "").slice(0, 10) === hoje) return atual;
  const r = await fetch("/proxy/catalogo");
  if (!r.ok) return atual;
  const j = (await r.json()) as { itens?: HitTicker[] };
  const itens = j.itens ?? [];
  if (!itens.length) return atual;
  const agora = new Date().toISOString();
  for (const h of itens) {
    const simbolo = String(h.symbol ?? "").trim().toUpperCase();
    if (!simbolo) continue;
    executar(
      db,
      `INSERT INTO tickers_catalogo (simbolo, nome, categoria, atualizado_em)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(simbolo) DO UPDATE SET
         nome = excluded.nome,
         categoria = excluded.categoria,
         atualizado_em = excluded.atualizado_em`,
      [simbolo, h.nome || simbolo, h.categoria || "Ações", agora],
    );
  }
  executar(
    db,
    `INSERT INTO configuracoes (chave, valor) VALUES ('catalogo_tickers_em', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [agora],
  );
  await salvarDb({ copia: false });
  return Number(consultar(db, `SELECT COUNT(*) AS n FROM tickers_catalogo`)[0]?.n ?? itens.length);
}
