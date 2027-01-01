// @ts-nocheck
/**
 * Proventos em dinheiro anunciados na lista pública da B3.
 * Não estima data de pagamento: a lista oficial não traz esse campo.
 */

const BASE = "https://sistemaswebb3-listados.b3.com.br";

function b64(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64");
}

async function getJson(path, obj) {
  const url = BASE + path + b64(obj);
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`B3 HTTP ${r.status}`);
  return r.json();
}

function classes(ticker) {
  if (/3$/.test(ticker)) return new Set(["ON"]);
  if (/4$/.test(ticker)) return new Set(["PN"]);
  if (/5$/.test(ticker)) return new Set(["PNA"]);
  if (/6$/.test(ticker)) return new Set(["PNB"]);
  if (/11$/.test(ticker)) return new Set(["UNT", "CI"]);
  return null;
}

function tipoDe(acao) {
  const t = String(acao || "").toUpperCase();
  if (t.includes("AMORT")) return "Amortização";
  if (t.includes("JRS") || t.includes("JCP") || t.includes("CAPITAL")) return "JCP";
  if (t.includes("REND")) return "Rendimento";
  if (t.includes("DIV")) return "Dividendo";
  return String(acao || "Provento");
}

function brData(s) {
  const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function numBr(s) {
  const n = Number(String(s ?? "").trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

export async function proventosB3(ticker) {
  const symbol = String(ticker || "").trim().toUpperCase();
  const alvo = classes(symbol);
  if (!alvo) {
    return { ticker: symbol, eventos: [], aviso: "fora da lista pública de ações da B3" };
  }
  const ini = await getJson("/listedCompaniesProxy/CompanyCall/GetInitialCompanies/", {
    language: "pt-br",
    pageNumber: 1,
    pageSize: 5,
    company: symbol,
  });
  const emp = (ini.results || [])[0];
  if (!emp?.tradingName) {
    return { ticker: symbol, eventos: [], aviso: "a B3 não listou esta empresa" };
  }
  const hoje = new Date().toISOString().slice(0, 10);
  const limite = new Date();
  limite.setMonth(limite.getMonth() - 18);
  const corte = limite.toISOString().slice(0, 10);
  const vistos = new Set();
  const eventos = [];
  for (let page = 1; page <= 8; page++) {
    const j = await getJson("/listedCompaniesProxy/CompanyCall/GetListedCashDividends/", {
      language: "pt-br",
      pageNumber: page,
      pageSize: 100,
      tradingName: emp.tradingName,
    });
    const rows = j.results || [];
    if (!rows.length) break;
    let maisNovo = "0000-00-00";
    for (const row of rows) {
      const dataCom = brData(row.lastDatePriorEx) || String(row.lastDateTimePriorEx || "").slice(0, 10);
      const dataAprovacao = brData(row.dateApproval);
      const marco = [dataCom, dataAprovacao].filter(Boolean).sort().at(-1) || "";
      if (marco > maisNovo) maisNovo = marco;
      if (!alvo.has(String(row.typeStock || "").toUpperCase())) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataCom)) continue;
      const ratio = numBr(row.ratio) || 1;
      const valorCota = numBr(row.valueCash) / ratio;
      if (!(valorCota > 0)) continue;
      const tipo = tipoDe(row.corporateAction);
      const dataPagamento =
        brData(row.paymentDate) || brData(row.datePayment) || brData(row.dataPagamento) || null;
      const futuro =
        (dataPagamento && dataPagamento >= hoje) ||
        (!dataPagamento && dataCom >= hoje) ||
        (!dataPagamento && dataAprovacao && dataAprovacao >= hoje && dataCom < dataAprovacao);
      if (!futuro) continue;
      const chave = `${symbol}|${tipo}|${dataCom}|${valorCota}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      eventos.push({
        ticker: symbol,
        tipo,
        dataCom,
        dataAprovacao,
        dataPagamento,
        valorCota,
        fonte: "B3",
      });
    }
    if (maisNovo && maisNovo < corte) break;
  }
  return {
    ticker: symbol,
    empresa: emp.tradingName,
    eventos,
    aviso: eventos.length
      ? null
      : "nenhum anúncio com pagamento ou data-com ainda pela frente",
  };
}
