/**
 * Catálogo público de tickers. Estados Unidos vem da Nasdaq (lista completa).
 * Brasil vem do COTAHIST do último pregão publicado pela B3.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const NASDAQ = "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt";
const OUTRAS = "https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt";

function categoriaEua(nome, etf) {
  if (etf === "Y") return "ETF USA";
  if (/reit/i.test(nome)) return "Reits";
  return "Stocks";
}

function categoriaBr(ticker, especie) {
  const t = ticker.toUpperCase();
  const e = especie.toUpperCase();
  if (e.includes("ETF") || /ETF/.test(e)) return "ETF Brasil";
  if (/(32|33|34|35|39)$/.test(t)) return "BDR";
  if (t.endsWith("11") && (e.includes("CI") || e.includes("FII") || e.includes("IMOB"))) return "Fundos Imobiliários";
  if (t.endsWith("11")) return "Fundos Imobiliários";
  return "Ações";
}

function linhasPipe(texto) {
  return texto.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("File Creation") && !l.startsWith("Symbol|") && !l.startsWith("ACT Symbol|"));
}

async function baixarTexto(url) {
  const r = await fetch(url, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.text();
}

function euaDe(textoNasdaq, textoOutras) {
  const out = [];
  for (const linha of linhasPipe(textoNasdaq)) {
    const p = linha.split("|");
    if (p.length < 7 || p[3] === "Y" || p[0] === "Symbol") continue;
    out.push({ symbol: p[0], nome: p[1] || p[0], categoria: categoriaEua(p[1] || "", p[6]) });
  }
  for (const linha of linhasPipe(textoOutras)) {
    const p = linha.split("|");
    if (p.length < 7 || p[6] === "Y" || p[0] === "ACT Symbol") continue;
    out.push({ symbol: p[0], nome: p[1] || p[0], categoria: categoriaEua(p[1] || "", p[4]) });
  }
  return out;
}

function dataPregao(diasAtras) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - diasAtras);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${d.getUTCFullYear()}`;
}

async function brasilDoPregao() {
  for (let i = 0; i < 8; i++) {
    const nome = `COTAHIST_D${dataPregao(i)}.ZIP`;
    const url = `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/${nome}`;
    try {
      const r = await fetch(url, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 1000) continue;
      const zip = `/tmp/${nome}`;
      writeFileSync(zip, buf);
      const texto = execFileSync("unzip", ["-p", zip], { encoding: "latin1", maxBuffer: 30_000_000 });
      const mapa = new Map();
      for (const linha of texto.split(/\r?\n/)) {
        if (!linha.startsWith("01")) continue;
        const ticker = linha.slice(12, 24).trim();
        const especie = linha.slice(39, 49).trim();
        const nome = linha.slice(27, 39).trim();
        if (!ticker || ticker.length < 4) continue;
        mapa.set(ticker, { symbol: ticker, nome: nome || ticker, categoria: categoriaBr(ticker, especie) });
      }
      if (mapa.size) return [...mapa.values()];
    } catch {
      /* tenta o pregão anterior */
    }
  }
  return [];
}

export async function montarCatalogo() {
  const [nasdaq, outras, brasil] = await Promise.all([
    baixarTexto(NASDAQ),
    baixarTexto(OUTRAS),
    brasilDoPregao(),
  ]);
  const visto = new Set();
  const itens = [];
  for (const h of [...brasil, ...euaDe(nasdaq, outras)]) {
    const k = h.symbol.toUpperCase();
    if (!k || visto.has(k)) continue;
    visto.add(k);
    itens.push({ symbol: k, nome: h.nome, categoria: h.categoria });
  }
  return itens;
}
