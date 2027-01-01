/**
 * Proxies de cotação também no build (web e desktop).
 * No dev o Vite já faz isso; aqui cobre produção/Nitro.
 */
import { lerLatest } from "../latest-release.mjs";
import { cotasCvm } from "../cota-fundo.mjs";
import { montarCatalogo } from "../catalogo-tickers.mjs";
import { proventosB3 } from "../b3-proventos.mjs";

const TESOURO_CSV =
  "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv";

type Evt = { url: URL; req: { method: string } };

export default async function cotacaoProxy(
  event: Evt,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const method = (event.req.method ?? "GET").toUpperCase();
  if (method !== "GET") return next();
  const path = event.url.pathname;

  if (path === "/proxy/tesouro" || path === "/proxy/tesouro-historico") {
    try {
      const historico = path === "/proxy/tesouro-historico";
      const r = await fetch(TESOURO_CSV, {
        headers: {
          "User-Agent": "ControleFinanceiroLocal/1.0",
          ...(historico ? {} : { Range: "bytes=0-16383" }),
        },
      });
      const cru = Buffer.from(await r.arrayBuffer());
      const buf = historico ? cru : cru.subarray(0, 16384);
      return new Response(buf, {
        headers: { "content-type": "text/plain; charset=latin1", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "tesouro" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/proxy/cota-fundo") {
    const lista = (event.url.searchParams.get("cnpj") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const pacote = await cotasCvm(lista);
      return new Response(JSON.stringify(pacote), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "cvm" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/proxy/busca") {
    const q = (event.url.searchParams.get("q") ?? "").trim();
    if (q.length < 2) {
      return new Response(JSON.stringify({ quotes: [] }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    }
    try {
      const dest = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`;
      const r = await fetch(dest, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
      const text = await r.text();
      return new Response(text, {
        status: r.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "busca" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/proxy/catalogo") {
    try {
      const itens = await montarCatalogo();
      return new Response(JSON.stringify({ itens }), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "catalogo" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/proxy/proventos-b3") {
    const ticker = (event.url.searchParams.get("ticker") ?? "").trim();
    if (!ticker) {
      return new Response(JSON.stringify({ error: "ticker obrigatório" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    try {
      const pacote = await proventosB3(ticker);
      return new Response(JSON.stringify(pacote), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "b3" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/proxy/cotacao") {
    const symbol = (event.url.searchParams.get("symbol") ?? "").trim();
    if (!symbol) {
      return new Response(JSON.stringify({ error: "symbol obrigatório" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    try {
      const modo = event.url.searchParams.get("modo");
      const period1 = event.url.searchParams.get("period1");
      const period2 = event.url.searchParams.get("period2");
      const range = event.url.searchParams.get("range") || "5d";
      const events = event.url.searchParams.get("events");
      const dest =
        modo === "resumo"
          ? `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=financialData,price`
          : period1 && period2
            ? `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${encodeURIComponent(period1)}&period2=${encodeURIComponent(period2)}${events ? `&events=${encodeURIComponent(events)}` : ""}`
            : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${encodeURIComponent(range)}${events ? `&events=${encodeURIComponent(events)}` : ""}`;
      const r = await fetch(dest, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
      const text = await r.text();
      return new Response(text, {
        status: r.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "proxy" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (path === "/api/latest") {
    try {
      const j = await lerLatest();
      return new Response(JSON.stringify(j), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "latest" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  }

  return next();
}
