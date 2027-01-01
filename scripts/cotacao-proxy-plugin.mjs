import { lerLatest } from "../server/latest-release.mjs";
import { cotasCvm } from "../server/cota-fundo.mjs";
import { montarCatalogo } from "../server/catalogo-tickers.mjs";
import { proventosB3 } from "../server/b3-proventos.mjs";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const TESOURO_CSV =
  "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv";

export function cotacaoProxyPlugin() {
  return {
    name: "cotacao-proxy",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const raw = req.url ?? "";
        const pathOnly = raw.split("?", 1)[0] ?? "";
        if (pathOnly === "/downloads/ControleFinanceiro-Setup.exe") {
          const exe = join(dirname(fileURLToPath(import.meta.url)), "..", "artifacts", "ControleFinanceiro-Setup.exe");
          if (!existsSync(exe)) {
            res.statusCode = 404;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("Instalador ainda não gerado.");
            return;
          }
          const st = statSync(exe);
          res.statusCode = 200;
          res.setHeader("content-type", "application/octet-stream");
          res.setHeader("content-disposition", 'attachment; filename="ControleFinanceiro-Setup.exe"');
          res.setHeader("content-length", String(st.size));
          res.setHeader("cache-control", "no-store");
          createReadStream(exe).pipe(res);
          return;
        }
        if (pathOnly === "/proxy/busca") {
          try {
            const u = new URL(raw, "http://127.0.0.1");
            const q = (u.searchParams.get("q") ?? "").trim();
            const dest = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`;
            const r = await fetch(dest, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
            const text = await r.text();
            res.statusCode = r.status;
            res.setHeader("content-type", "application/json; charset=utf-8");
            res.setHeader("cache-control", "no-store");
            res.end(text);
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "busca" }));
          }
          return;
        }
        if (pathOnly === "/proxy/catalogo") {
          try {
            const itens = await montarCatalogo();
            res.statusCode = 200;
            res.setHeader("content-type", "application/json; charset=utf-8");
            res.setHeader("cache-control", "no-store");
            res.end(JSON.stringify({ itens }));
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "catalogo" }));
          }
          return;
        }
        if (pathOnly === "/api/latest") {
          try {
            const j = await lerLatest();
            res.statusCode = 200;
            res.setHeader("content-type", "application/json");
            res.setHeader("cache-control", "no-store");
            res.end(JSON.stringify(j));
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "latest" }));
          }
          return;
        }
        if (pathOnly === "/proxy/tesouro" || pathOnly === "/proxy/tesouro-historico") {
          try {
            const historico = pathOnly === "/proxy/tesouro-historico";
            const r = await fetch(TESOURO_CSV, {
              headers: {
                "User-Agent": "ControleFinanceiroLocal/1.0",
                ...(historico ? {} : { Range: "bytes=0-16383" }),
              },
            });
            const cru = Buffer.from(await r.arrayBuffer());
            const buf = historico ? cru : cru.subarray(0, 16384);
            res.statusCode = 200;
            res.setHeader("content-type", "text/plain; charset=latin1");
            res.setHeader("cache-control", "no-store");
            res.end(buf);
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "tesouro falhou" }));
          }
          return;
        }
        if (pathOnly === "/proxy/cota-fundo") {
          const u = new URL(raw, "http://127.0.0.1");
          const lista = (u.searchParams.get("cnpj") ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          try {
            const pacote = await cotasCvm(lista);
            res.statusCode = 200;
            res.setHeader("content-type", "application/json");
            res.setHeader("cache-control", "no-store");
            res.end(JSON.stringify(pacote));
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "cvm" }));
          }
          return;
        }
        if (pathOnly === "/proxy/proventos-b3") {
          const u = new URL(raw, "http://127.0.0.1");
          const ticker = (u.searchParams.get("ticker") ?? "").trim();
          if (!ticker) {
            res.statusCode = 400;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: "ticker obrigatório" }));
            return;
          }
          try {
            const pacote = await proventosB3(ticker);
            res.statusCode = 200;
            res.setHeader("content-type", "application/json; charset=utf-8");
            res.setHeader("cache-control", "no-store");
            res.end(JSON.stringify(pacote));
          } catch (err) {
            res.statusCode = 502;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : "b3" }));
          }
          return;
        }
        if (pathOnly !== "/proxy/cotacao") {
          next();
          return;
        }
        try {
          const u = new URL(raw, "http://127.0.0.1");
          const symbol = (u.searchParams.get("symbol") ?? "").trim();
          if (!symbol) {
            res.statusCode = 400;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ error: "symbol obrigatório" }));
            return;
          }
          const modo = u.searchParams.get("modo");
          const period1 = u.searchParams.get("period1");
          const period2 = u.searchParams.get("period2");
          const range = u.searchParams.get("range") || "5d";
          const events = u.searchParams.get("events");
          const dest =
            modo === "resumo"
              ? `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=financialData,price`
              : period1 && period2
                ? `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${encodeURIComponent(period1)}&period2=${encodeURIComponent(period2)}${events ? `&events=${encodeURIComponent(events)}` : ""}`
                : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${encodeURIComponent(range)}${events ? `&events=${encodeURIComponent(events)}` : ""}`;
          const r = await fetch(dest, {
            headers: { "User-Agent": "ControleFinanceiroLocal/1.0" },
          });
          const text = await r.text();
          res.statusCode = r.status;
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.setHeader("cache-control", "no-store");
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : "proxy falhou" }));
        }
      });
    },
  };
}
