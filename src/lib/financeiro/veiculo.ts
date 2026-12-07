/** Veículo é um bem. Vários lançamentos somam no custo e a quantidade permanece 1. */

export const TIPOS_CUSTO_VEICULO = ["Aquisição", "Parcela", "Acessório"] as const;
export const TIPO_VENDA_VEICULO = "Venda";

/** IPVA, seguro, combustível e revisão não existem neste módulo. São despesa. */

export const ISENCAO_UNICO_BEM = 35_000;

export function aliquotaGcap(ganho: number): number {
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
