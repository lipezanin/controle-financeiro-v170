/**
 * Tendência pelo fechamento diário (média de 20 e de 50 pregões).
 * O preço alvo de venda é o que o usuário grava. O Yahoo gratuito não entrega alvo de analista.
 */

import { consultar, executar, getDb, salvarDb } from "@/lib/financeiro/db";
import { B3 } from "@/services/cotacao-ativos-service";
import { serieCotacao } from "@/services/historico-mercado-service";

export type SinalAtivo = {
  ticker: string;
  categoria: string;
  preco: number | null;
  mm20: number | null;
  mm50: number | null;
  tendencia: "Alta" | "Queda" | "Lateral" | "Sem histórico";
  orientacao: "Compra" | "Venda" | "Neutro";
  motivo: string;
  alvoVenda: number | null;
};

function media(valores: number[], n: number): number | null {
  if (valores.length < n) return null;
  const fatia = valores.slice(-n);
  return fatia.reduce((s, v) => s + v, 0) / n;
}

function classificar(
  preco: number | null,
  mm20: number | null,
  mm50: number | null,
  alvo: number | null,
): Pick<SinalAtivo, "tendencia" | "orientacao" | "motivo"> {
  if (preco == null || mm20 == null) {
    return {
      tendencia: "Sem histórico",
      orientacao: "Neutro",
      motivo: "Sem fechamentos suficientes para a média de 20 pregões.",
    };
  }
  const alta = mm50 != null ? preco > mm20 && mm20 >= mm50 : preco > mm20;
  const queda = mm50 != null ? preco < mm20 && mm20 <= mm50 : preco < mm20;
  const tendencia = alta ? "Alta" : queda ? "Queda" : "Lateral";
  if (alvo != null && alvo > 0 && preco >= alvo) {
    return { tendencia, orientacao: "Venda", motivo: "Atingiu o preço alvo de venda." };
  }
  if (queda) return { tendencia, orientacao: "Venda", motivo: "A média móvel aponta queda." };
  if (alta) return { tendencia, orientacao: "Compra", motivo: "A média móvel aponta alta." };
  return { tendencia, orientacao: "Neutro", motivo: "Sem tendência definida entre as médias de 20 e 50 pregões." };
}

async function alvos(): Promise<Map<string, number>> {
  const db = await getDb();
  const mapa = new Map<string, number>();
  for (const r of consultar(db, `SELECT ticker, preco_venda FROM alvos_preco`)) {
    const preco = Number(r.preco_venda);
    if (r.ticker && preco > 0) mapa.set(String(r.ticker).toUpperCase(), preco);
  }
  return mapa;
}

function montar(ticker: string, categoria: string, closes: number[], alvo: number | null): SinalAtivo {
  const preco = closes.length ? closes[closes.length - 1] : null;
  const mm20 = media(closes, 20);
  const mm50 = media(closes, 50);
  return { ticker, categoria, preco, mm20, mm50, alvoVenda: alvo, ...classificar(preco, mm20, mm50, alvo) };
}

/** Histórico local. Se não houver 20 fechamentos, completa com o gráfico diário do Yahoo. */
export async function lerSinaisLocais(itens: { ticker: string; categoria: string }[]): Promise<SinalAtivo[]> {
  const db = await getDb();
  const mapa = await alvos();
  const unicos = new Map<string, string>();
  for (const item of itens) {
    const ticker = item.ticker.trim().toUpperCase();
    if (ticker) unicos.set(ticker, item.categoria);
  }
  const fila = [...unicos.entries()];
  const out: SinalAtivo[] = new Array(fila.length);
  let cursor = 0;
  async function worker() {
    while (cursor < fila.length) {
      const i = cursor;
      cursor += 1;
      const [ticker, categoria] = fila[i];
      const linhas = consultar(db, `SELECT preco FROM historico_cotacoes WHERE ticker = ? ORDER BY data`, [ticker]);
      let closes = linhas.map((r) => Number(r.preco) || 0).filter((v) => v > 0);
      if (closes.length < 20 && categoria !== "Fundos de Investimento" && categoria !== "Renda Fixa") {
        closes = await fechamentosYahoo(ticker, categoria);
      }
      out[i] = montar(ticker, categoria, closes, mapa.get(ticker) ?? null);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, fila.length) }, () => worker()));
  return out.filter(Boolean);
}

const cacheYahoo = new Map<string, number[]>();

async function fechamentosYahoo(ticker: string, categoria: string): Promise<number[]> {
  const chave = `${categoria}|${ticker.toUpperCase()}`;
  const guardado = cacheYahoo.get(chave);
  if (guardado && guardado.length >= 20) return guardado;
  const local = (await serieCotacao(ticker)).map((p) => p.valor).filter((v) => v > 0);
  if (local.length >= 50) return local;
  const symbol = B3.has(categoria) ? `${ticker}.SA` : ticker;
  const r = await fetch(`/proxy/cotacao?symbol=${encodeURIComponent(symbol)}&range=1y&interval=1d`);
  if (!r.ok) return local;
  const json = (await r.json()) as {
    chart?: { result?: { indicators?: { quote?: { close?: (number | null)[] }[] } }[] };
  };
  const close = json.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
  const yahoo = close.filter((v): v is number => typeof v === "number" && v > 0);
  const usado = yahoo.length > local.length ? yahoo : local;
  if (usado.length >= 20) cacheYahoo.set(chave, usado);
  return usado;
}

export async function lerSinal(ticker: string, categoria: string): Promise<SinalAtivo> {
  const mapa = await alvos();
  const closes = await fechamentosYahoo(ticker, categoria);
  return montar(ticker, categoria, closes, mapa.get(ticker.toUpperCase()) ?? null);
}

export async function salvarAlvoVenda(ticker: string, preco: number | null): Promise<void> {
  const db = await getDb();
  const chave = ticker.trim().toUpperCase();
  if (!chave) return;
  executar(
    db,
    `INSERT INTO alvos_preco (ticker, preco_venda) VALUES (?, ?)
     ON CONFLICT(ticker) DO UPDATE SET preco_venda = excluded.preco_venda`,
    [chave, preco && preco > 0 ? preco : null],
  );
  await salvarDb();
}

export type Monitorado = {
  ticker: string;
  categoria: string;
  precoCompra: number | null;
  precoVenda: number | null;
};

export const PRAZOS_GRAFICO = [
  { id: "1d", rotulo: "1D", range: "1d", interval: "5m" },
  { id: "30d", rotulo: "30D", range: "1mo", interval: "1d" },
  { id: "6m", rotulo: "6M", range: "6mo", interval: "1d" },
  { id: "1a", rotulo: "1A", range: "1y", interval: "1d" },
  { id: "5a", rotulo: "5A", range: "5y", interval: "1wk" },
] as const;

export type PrazoGrafico = (typeof PRAZOS_GRAFICO)[number]["id"];

export async function listarMonitorados(): Promise<Monitorado[]> {
  const db = await getDb();
  return consultar(
    db,
    `SELECT ticker, categoria, preco_compra, preco_venda FROM alvos_preco
     WHERE COALESCE(monitorar, 0) = 1
       AND (deleted_at IS NULL OR TRIM(COALESCE(deleted_at, '')) = '')
     ORDER BY ticker`,
  ).map((r) => ({
    ticker: String(r.ticker),
    categoria: String(r.categoria ?? ""),
    precoCompra: r.preco_compra == null ? null : Number(r.preco_compra),
    precoVenda: r.preco_venda == null ? null : Number(r.preco_venda),
  }));
}

export async function salvarMonitor(input: {
  ticker: string;
  categoria: string;
  precoCompra: number | null;
  precoVenda: number | null;
}): Promise<void> {
  const db = await getDb();
  const ticker = input.ticker.trim().toUpperCase();
  if (!ticker) return;
  const agora = new Date().toISOString();
  executar(
    db,
    `INSERT INTO alvos_preco (ticker, categoria, preco_compra, preco_venda, monitorar, sync_status, updated_at)
     VALUES (?, ?, ?, ?, 1, 'pending', ?)
     ON CONFLICT(ticker) DO UPDATE SET
       categoria = excluded.categoria,
       preco_compra = excluded.preco_compra,
       preco_venda = excluded.preco_venda,
       monitorar = 1,
       deleted_at = NULL,
       sync_status = 'pending',
       updated_at = excluded.updated_at`,
    [ticker, input.categoria, input.precoCompra, input.precoVenda, agora],
  );
  await salvarDb();
}

export async function removerMonitor(ticker: string): Promise<void> {
  const db = await getDb();
  executar(
    db,
    `UPDATE alvos_preco SET monitorar = 0, sync_status = 'pending', updated_at = ? WHERE ticker = ?`,
    [new Date().toISOString(), ticker.trim().toUpperCase()],
  );
  await salvarDb();
}

export async function precosMonitor(lista: Monitorado[]): Promise<Record<string, number>> {
  const db = await getDb();
  const out: Record<string, number> = {};
  const faltam: Monitorado[] = [];
  for (const m of lista) {
    const row = consultar(db, `SELECT preco FROM cotacoes_ativos WHERE upper(ticker) = ?`, [m.ticker.toUpperCase()])[0];
    const preco = Number(row?.preco);
    if (preco > 0) out[m.ticker] = preco;
    else faltam.push(m);
  }
  let cursor = 0;
  async function worker() {
    while (cursor < faltam.length) {
      const m = faltam[cursor];
      cursor += 1;
      try {
        const serie = await serieMonitor(m.ticker, m.categoria || "Ações", "30d");
        const ultimo = serie.length ? serie[serie.length - 1].preco : 0;
        if (ultimo > 0) out[m.ticker] = ultimo;
      } catch {
        /* um ticker sem cotação não esconde os outros */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, faltam.length) }, () => worker()));
  return out;
}

export async function serieMonitor(
  ticker: string,
  categoria: string,
  prazo: PrazoGrafico,
): Promise<{ data: string; preco: number }[]> {
  const def = PRAZOS_GRAFICO.find((p) => p.id === prazo) ?? PRAZOS_GRAFICO[2];
  const symbol = B3.has(categoria) || !categoria ? `${ticker.toUpperCase()}.SA` : ticker.toUpperCase();
  const r = await fetch(
    `/proxy/cotacao?symbol=${encodeURIComponent(symbol)}&range=${def.range}&interval=${def.interval}`,
  );
  if (!r.ok) return [];
  const json = (await r.json()) as {
    chart?: { result?: { timestamp?: number[]; indicators?: { quote?: { close?: (number | null)[] }[] } }[] };
  };
  const bloco = json.chart?.result?.[0];
  const tempos = bloco?.timestamp ?? [];
  const fecha = bloco?.indicators?.quote?.[0]?.close ?? [];
  const pontos: { data: string; preco: number }[] = [];
  for (let i = 0; i < tempos.length; i++) {
    const preco = fecha[i];
    const ts = tempos[i];
    if (preco == null || ts == null || !(preco > 0)) continue;
    const d = new Date(ts * 1000);
    const data =
      prazo === "1d"
        ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : d.toISOString().slice(0, 10);
    pontos.push({ data, preco });
  }
  return pontos;
}
