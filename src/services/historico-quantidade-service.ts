import type { Database } from "sql.js";
import { consultar, executar } from "@/lib/financeiro/db";

const FORA = new Set(["Imóvel", "Imóveis", "Renda Fixa", "Bonds - Renda Fixa", "Treasuries - Renda Fixa", "Previdência Privada"]);

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}

function diaSeguinte(iso: string): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
}

function garantir(db: Database): void {
  executar(
    db,
    `CREATE TABLE IF NOT EXISTS historico_quantidade (
      ticker TEXT NOT NULL,
      data TEXT NOT NULL,
      quantidade REAL NOT NULL,
      PRIMARY KEY (ticker, data)
    )`,
  );
}

function aplicar(prev: number, tipo: string, qtd: number, fator: number): number {
  if (tipo === "Venda" || tipo === "Resgate") return Math.max(0, prev - qtd);
  if (tipo === "Compra" || tipo === "Aplicação" || tipo === "Bonificação" || tipo === "Subscrição") return prev + qtd;
  if (tipo === "Desdobramento" && fator > 0) return prev * fator;
  if (tipo === "Grupamento" && fator > 0) return fator >= 1 ? prev / fator : prev * fator;
  return prev;
}

/** Uma linha por dia, do primeiro lançamento até hoje. A quantidade do dia é a do fechamento. */
export function reconstruirHistoricoQuantidade(db: Database): void {
  garantir(db);
  const linhas = consultar(
    db,
    `SELECT substr(data,1,10) AS data, UPPER(TRIM(ticker)) AS ticker, COALESCE(categoria,'') AS categoria,
            tipo_operacao AS tipo, quantidade, qtd_acumulada AS acum, fator_desdob AS fator
     FROM transacoes
     WHERE ticker IS NOT NULL AND TRIM(ticker) <> ''
     ORDER BY substr(data,1,10), id`,
  );
  const porTicker = new Map<string, Map<string, { cat: string; tipo: string; qtd: number; acum: number | null; fator: number }[]>>();
  for (const r of linhas) {
    const categoria = String(r.categoria ?? "");
    if (FORA.has(categoria) || categoria.startsWith("Imóve")) continue;
    const ticker = String(r.ticker ?? "");
    const data = String(r.data ?? "");
    if (!ticker || !/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
    const dias = porTicker.get(ticker) ?? new Map();
    const lista = dias.get(data) ?? [];
    lista.push({
      cat: categoria,
      tipo: String(r.tipo ?? ""),
      qtd: Math.abs(num(r.quantidade)),
      acum: r.acum == null || r.acum === "" ? null : num(r.acum),
      fator: num(r.fator),
    });
    dias.set(data, lista);
    porTicker.set(ticker, dias);
  }

  const fim = hoje();
  executar(db, "DELETE FROM historico_quantidade");
  for (const [ticker, dias] of porTicker) {
      const acc = new Map<string, number>();
      const datas = [...dias.keys()].sort();
      const fechamento = new Map<string, number>();
      for (const data of datas) {
        for (const mov of dias.get(data) ?? []) {
          const prev = acc.get(mov.cat) ?? 0;
          const mudou = mov.acum != null && Math.abs(mov.acum - prev) > 1e-6;
          acc.set(mov.cat, mudou ? mov.acum! : aplicar(prev, mov.tipo, mov.qtd, mov.fator));
        }
        let total = 0;
        for (const v of acc.values()) total += v;
        fechamento.set(data, total);
      }
      let cursor = datas[0];
      let qtd = 0;
      if (!cursor) continue;
      while (cursor <= fim) {
        if (fechamento.has(cursor)) qtd = fechamento.get(cursor) ?? 0;
        executar(
          db,
          `INSERT INTO historico_quantidade (ticker, data, quantidade) VALUES (?, ?, ?)`,
          [ticker, cursor, qtd],
        );
        cursor = diaSeguinte(cursor);
      }
    }
}

export function quantidadeNaData(db: Database, ticker: string, data: string): number {
  garantir(db);
  const tem = consultar(db, `SELECT 1 AS v FROM historico_quantidade LIMIT 1`);
  const max = consultar(db, `SELECT MAX(data) AS d FROM historico_quantidade`)[0]?.d;
  if (!tem.length || (typeof max === "string" && max < hoje())) reconstruirHistoricoQuantidade(db);
  const linha = consultar(
    db,
    `SELECT quantidade FROM historico_quantidade
     WHERE ticker = ? AND data <= ?
     ORDER BY data DESC LIMIT 1`,
    [ticker.toUpperCase(), data],
  )[0];
  return num(linha?.quantidade);
}
