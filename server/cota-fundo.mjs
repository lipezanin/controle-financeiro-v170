/**
 * Cota diária de fundo pela CVM (informe diário, arquivo público).
 * Baixa o zip do mês uma vez. Guarda a série só dos CNPJs pedidos.
 */
import zlib from "node:zlib";

const zips = new Map();
const seriesMes = new Map();

function soDigitos(v) {
  return String(v ?? "").replace(/\D/g, "");
}

function yyyymm(data) {
  return `${data.getFullYear()}${String(data.getMonth() + 1).padStart(2, "0")}`;
}

function unzipPrimeiro(buf) {
  if (buf.length < 30 || buf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error("A CVM não devolveu um zip.");
  }
  const method = buf.readUInt16LE(8);
  const flags = buf.readUInt16LE(6);
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  let compSize = buf.readUInt32LE(18);
  if (flags & 0x08 || compSize === 0) {
    const idx = buf.indexOf(Buffer.from([0x50, 0x4b, 0x07, 0x08]), start);
    compSize = idx > start ? idx - start : buf.length - start;
  }
  const data = buf.subarray(start, start + compSize);
  if (method === 0) return data;
  if (method === 8) return zlib.inflateRawSync(data);
  throw new Error("Zip da CVM em formato não suportado.");
}

function lerSerie(csv, pedidos) {
  const linhas = csv.toString("latin1").split(/\r?\n/);
  const cab = (linhas[0] ?? "").split(";");
  const iCnpj = cab.findIndex((c) => /CNPJ_FUNDO/i.test(c));
  const iData = cab.findIndex((c) => c.trim() === "DT_COMPTC");
  const iCota = cab.findIndex((c) => c.trim() === "VL_QUOTA");
  if (iCnpj < 0 || iData < 0 || iCota < 0) throw new Error("Cabeçalho do informe diário mudou.");
  const serie = new Map();
  for (const cnpj of pedidos) serie.set(cnpj, []);
  for (let i = 1; i < linhas.length; i++) {
    const col = linhas[i].split(";");
    const cnpj = soDigitos(col[iCnpj]);
    if (!serie.has(cnpj)) continue;
    const cota = Number(String(col[iCota] ?? "").replace(",", "."));
    const data = String(col[iData] ?? "").slice(0, 10);
    if (!cota || !data) continue;
    serie.get(cnpj).push({ data, cota });
  }
  return serie;
}

async function zipDoMes(mes) {
  const guardado = zips.get(mes);
  if (guardado) return guardado;
  const url = `https://dados.cvm.gov.br/dados/FI/DOC/INF_DIARIO/DADOS/inf_diario_fi_${mes}.zip`;
  const r = await fetch(url, { headers: { "User-Agent": "ControleFinanceiroLocal/1.0" } });
  if (!r.ok) throw new Error(`CVM ${mes} HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  zips.set(mes, buf);
  return buf;
}

async function serieDoMes(mes, pedidos) {
  let mapa = seriesMes.get(mes);
  if (!mapa) {
    mapa = new Map();
    seriesMes.set(mes, mapa);
  }
  const faltam = pedidos.filter((c) => !mapa.has(c));
  if (!faltam.length) return mapa;
  const extra = lerSerie(unzipPrimeiro(await zipDoMes(mes)), faltam);
  for (const [cnpj, pontos] of extra) mapa.set(cnpj, pontos);
  return mapa;
}

/** pedidos: lista de CNPJs. Devolve a última cota e a série dos meses recentes. */
export async function cotasCvm(cnpjs) {
  const pedidos = [...new Set(cnpjs.map(soDigitos).filter((d) => d.length === 14))];
  if (!pedidos.length) return { cotas: [], series: [] };
  const hoje = new Date();
  const acumulado = new Map(pedidos.map((c) => [c, []]));
  let ultimoErro = "CVM sem arquivo.";
  let algum = false;
  for (let n = 0; n < 3; n++) {
    const mes = yyyymm(new Date(hoje.getFullYear(), hoje.getMonth() - n, 1));
    try {
      const mapa = await serieDoMes(mes, pedidos);
      algum = true;
      for (const cnpj of pedidos) acumulado.get(cnpj).push(...(mapa.get(cnpj) ?? []));
    } catch (e) {
      ultimoErro = e instanceof Error ? e.message : "Falha na CVM";
    }
  }
  if (!algum) throw new Error(ultimoErro);
  const cotas = [];
  const series = [];
  for (const cnpj of pedidos) {
    const vistos = new Map();
    for (const p of acumulado.get(cnpj)) vistos.set(p.data, p.cota);
    const pontos = [...vistos.entries()].map(([data, cota]) => ({ data, cota })).sort((a, b) => a.data.localeCompare(b.data));
    if (!pontos.length) continue;
    const ultimo = pontos[pontos.length - 1];
    cotas.push({ cnpj, data: ultimo.data, cota: ultimo.cota });
    series.push({ cnpj, pontos });
  }
  if (!cotas.length) throw new Error(ultimoErro);
  return { cotas, series };
}
