/** Regras de IRPF e IRPFM usadas pelo motor. Funções puras, sem banco. */

export const INICIO_IRPFM = "2026-01-01";
export const INICIO_EXTERIOR_15 = "2024-01-01";
export const ISENCAO_UNICO_BEM = 35_000;
export const LIMITE_DIVIDENDO_MES = 50_000;

export function entraIrpfmNaData(data: string): boolean {
  return data.slice(0, 10) >= INICIO_IRPFM;
}

export function ehAplicacaoExterior(origem: string, tipo: string): boolean {
  if (origem === "Internacional") return true;
  return /stocks|etf.?s? usa|reit|bonds|treasur/i.test(tipo);
}

export function fundoForaDoIrpfm(nome: string): boolean {
  return /incentivad|12\.431|infraestrutura|deb[eê]nture incentivada/i.test(nome);
}

/** Principal informado na descrição do VGBL. Sem isso, vale o valor lançado. */
export function principalInformado(descricao: string): number {
  const m = descricao.match(/principal\s*[:=]?\s*([\d.]+,\d{2}|\d+(?:\.\d+)?)/i);
  if (!m) return 0;
  const bruto = m[1].includes(",") ? m[1].replace(/\./g, "").replace(",", ".") : m[1];
  const n = Number(bruto);
  return Number.isFinite(n) ? n : 0;
}

/** Imposto pago fora só até os 15% daquele mesmo rendimento. O excedente se perde. */
export function creditoImpostoExterior(rendimento: number, impostoPagoFora: number): number {
  const devido = Math.max(0, rendimento) * 0.15;
  return Math.min(devido, Math.max(0, impostoPagoFora));
}

/** LC 224/2025 alterou o art. 9º da Lei 9.249/1995. A retenção é definitiva para pessoa física. */
export function aliquotaJcp(data: string): number {
  const dia = data.slice(0, 10);
  if (dia < "2026-01-01") return 0.15;
  if (dia < "2028-01-01") return 0.175;
  return 0.2;
}

/** 10% sobre o que passar de R$ 50 mil no mês, na mesma empresa, a partir de 2026. */
export function retencaoDividendo(totalMesEmpresa: number, data: string): number {
  if (data.slice(0, 10) < INICIO_IRPFM) return 0;
  return Math.max(0, totalMesEmpresa - LIMITE_DIVIDENDO_MES) * 0.1;
}

/**
 * Art. 16-B. Se a alíquota da empresa não foi informada, não inventa redução.
 * Excesso = alíquota da PJ + alíquota do IRPFM − 34%.
 */
export function redutor16b(distribuicao: number, aliqPj: number, aliqIrpfm: number): number {
  if (distribuicao <= 0 || aliqPj <= 0) return 0;
  const excesso = aliqPj + aliqIrpfm - 0.34;
  if (excesso <= 0) return 0;
  return distribuicao * excesso;
}

/** Ganho de capital, faixas de 15% a 22,5% sobre o ganho do mês. */
export function impostoGcap(ganho: number): number {
  if (ganho <= 0) return 0;
  const faixas = [
    { ate: 5_000_000, aliq: 0.15 },
    { ate: 10_000_000, aliq: 0.175 },
    { ate: 30_000_000, aliq: 0.2 },
    { ate: Number.POSITIVE_INFINITY, aliq: 0.225 },
  ];
  let restante = ganho;
  let anterior = 0;
  let imposto = 0;
  for (const faixa of faixas) {
    const largura = Math.min(restante, faixa.ate - anterior);
    if (largura > 0) imposto += largura * faixa.aliq;
    restante -= largura;
    anterior = faixa.ate;
    if (restante <= 0) break;
  }
  return imposto;
}

/** FR1 da Lei 7.713/1988, art. 18. Aquisição depois de 1988 não reduz. */
export function reduzirGanhoImovel(ganho: number, aquisicao: string, venda: string): { tributavel: number; nota: string } {
  if (ganho <= 0) return { tributavel: 0, nota: "Sem ganho." };
  const ano = Number(aquisicao.slice(0, 4));
  let g = ganho;
  const notas: string[] = [];
  if (ano > 0 && ano <= 1988) {
    const pct = ano <= 1969 ? 1 : (1988 - ano + 1) * 0.05;
    g = ganho * (1 - pct);
    notas.push(`FR1 ${Math.round(pct * 100)}% pela aquisição em ${ano}`);
  }
  if (ano > 0 && ano <= 1995 && venda >= "1996-01-01") {
    const inicio = aquisicao > "1996-01-01" ? aquisicao : "1996-01-01";
    const meses = mesesEntre(inicio, venda);
    const fr = 1 / 1.006 ** Math.max(0, meses);
    g *= fr;
    notas.push(`FR2 ${fr.toFixed(4)} a partir de 1996`);
  }
  if (notas.length === 0) notas.push("Sem fator de redução: aquisição a partir de 1996.");
  return { tributavel: Math.max(0, g), nota: notas.join(" · ") };
}

function mesesEntre(de: string, ate: string): number {
  const a = new Date(`${de.slice(0, 10)}T12:00:00`);
  const b = new Date(`${ate.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a) return 0;
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

export type AlienacaoMes = { nome: string; valor: number; ganho: number };

/** Isenção de R$ 35 mil só se foi o único bem alienado no mês. A faixa incide sobre a soma. */
export function apurarGcapDoMes(itens: AlienacaoMes[]): { imposto: number; isento: boolean; ganho: number } {
  const vendas = itens.filter((i) => i.valor > 0.004);
  if (vendas.length === 1 && vendas[0].valor <= ISENCAO_UNICO_BEM + 1e-9) {
    return { imposto: 0, isento: true, ganho: 0 };
  }
  const ganho = itens.reduce((s, i) => s + Math.max(0, i.ganho), 0);
  return { imposto: impostoGcap(ganho), isento: false, ganho };
}

/** Último dia útil do mês seguinte. Feriado nacional não entra; sábado e domingo voltam para sexta. */
export function ultimoDiaUtilSeguinte(ano: number, mes: number): string {
  const dt = new Date(ano, mes + 1, 0);
  const dia = dt.getDay();
  if (dia === 0) dt.setDate(dt.getDate() - 2);
  else if (dia === 6) dt.setDate(dt.getDate() - 1);
  return dt.toLocaleDateString("pt-BR");
}

export function aliquotaDarfCesta(cesta: string): number {
  if (cesta === "daytrade" || cesta === "fii" || cesta === "fiagro") return 0.2;
  if (cesta === "exterior") return 0;
  return 0.15;
}
