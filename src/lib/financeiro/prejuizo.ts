/** Compensação de prejuízo por cesta. Não mistura uma cesta com outra. */

export type Cesta =
  | "acoes"
  | "daytrade"
  | "fii"
  | "fiagro"
  | "bdr"
  | "etf"
  | "etf_rf"
  | "opcoes"
  | "ouro"
  | "termo"
  | "exterior";

export const CESTAS: Cesta[] = [
  "acoes",
  "daytrade",
  "fii",
  "fiagro",
  "bdr",
  "etf",
  "etf_rf",
  "opcoes",
  "ouro",
  "termo",
  "exterior",
];

export const NOME_CESTA: Record<Cesta, string> = {
  acoes: "Ações no mercado à vista",
  daytrade: "Day trade",
  fii: "FII",
  fiagro: "Fiagro",
  bdr: "BDR",
  etf: "ETF de renda variável",
  etf_rf: "ETF de renda fixa",
  opcoes: "Opções",
  ouro: "Ouro",
  termo: "Termo",
  exterior: "Exterior",
};

export function saldoZerado(): Record<Cesta, number> {
  const saldo = {} as Record<Cesta, number>;
  for (const cesta of CESTAS) saldo[cesta] = 0;
  return saldo;
}

export type OpCesta = {
  mes: number;
  cesta: Cesta;
  gc: number;
  venda: number;
  entraIrpfm: boolean;
};

export type LinhaPrejuizo = {
  cesta: Cesta;
  mes: number;
  ganho: number;
  perda: number;
  saldoAntes: number;
  compensado: number;
  tributavel: number;
  saldoDepois: number;
  isento: boolean;
  irpfm: number;
};

const EPS = 1e-9;

export function apurarCestas(
  ops: OpCesta[],
  saldoInicial: Record<Cesta, number>,
  isencaoAcoes: number,
): LinhaPrejuizo[] {
  const linhas: LinhaPrejuizo[] = [];
  for (const cesta of CESTAS) {
    let saldo = Math.max(0, saldoInicial[cesta] || 0);
    for (let mes = 1; mes <= 12; mes++) {
      const doMes = ops.filter((o) => o.cesta === cesta && o.mes === mes);
      let ganho = 0;
      let perda = 0;
      let venda = 0;
      let ganhoEntra = 0;
      for (const o of doMes) {
        venda += Math.max(0, o.venda);
        if (o.gc >= 0) {
          ganho += o.gc;
          if (o.entraIrpfm) ganhoEntra += o.gc;
        } else {
          perda += -o.gc;
        }
      }
      const saldoAntes = saldo;
      saldo += perda;
      const isento = cesta === "acoes" && venda <= isencaoAcoes + EPS && ganho > EPS;
      let compensado = 0;
      let tributavel = 0;
      if (!isento && ganho > EPS) {
        compensado = Math.min(saldo, ganho);
        tributavel = ganho - compensado;
        saldo -= compensado;
      }
      const irpfm = ganho > EPS ? tributavel * (ganhoEntra / ganho) : 0;
      linhas.push({
        cesta,
        mes,
        ganho,
        perda,
        saldoAntes,
        compensado,
        tributavel,
        saldoDepois: saldo,
        isento,
        irpfm,
      });
    }
  }
  return linhas;
}
