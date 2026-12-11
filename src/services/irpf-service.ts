/**
 * Motor IRPFM (Lei 15.270/2025) e DARF 6015 — mesmas fórmulas da aba IMPOSTO.
 *
 * Alíquota efetiva sobre a base acumulada:
 *   até R$ 600 mil → 0%
 *   de 600 mil a 1,2 milhão → rampa linear 0–10%
 *   acima de R$ 1,2 milhão → 10%
 * Imposto teórico = base_acumulada × alíquota.
 * Escudo fiscal = crédito acumulado − imposto teórico.
 * O crédito do ganho de bolsa é o imposto devido, não só o DARF já marcado como pago.
 * IRPFM só a partir de 1/1/2026. Exterior financeiro: 15% na declaração desde 1/1/2024.
 */

import { consultar, getDb, type LinhaSql } from "@/lib/financeiro/db";
import { ehImovel, ehSaidaImovel, entraNoCustoImovel } from "@/lib/financeiro/imovel";
import {
  aliquotaDarfCesta,
  apurarGcapDoMes,
  creditoImpostoExterior,
  ehAplicacaoExterior,
  entraIrpfmNaData,
  fundoForaDoIrpfm,
  impostoGcap,
  INICIO_EXTERIOR_15,
  principalInformado,
  reduzirGanhoImovel,
  redutor16b,
  retencaoDividendo,
  ultimoDiaUtilSeguinte,
  type AlienacaoMes,
} from "@/lib/financeiro/regras-ir";
import { fichaPrejuizo } from "@/services/prejuizo-service";
import { ganhosVeiculoNoAno } from "@/services/veiculo-service";
import { garantirImportacaoInicial } from "@/utils/import-excel";

export const TIPO_CONSULTORIO = "Distribuição de Lucros - Consultório Médico";

export const MESES_CURTOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

const EPS = 1e-9;

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

/** Compara classificação sem acento: Obrigatório, Isento, Neutro, Excluído do limite. */
export function normFiscal(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Obrigatório e Neutro entram na base do IRPFM. Isento e Excluído do limite não entram. */
export function entraNaBaseIrpfm(classificacao: string): boolean {
  const n = normFiscal(classificacao);
  return n === "obrigatorio" || n === "neutro";
}

/** Excluído do limite continua no DARF próprio. Isento não gera DARF. Sem classificação, o DARF antigo permanece. */
export function entraNoDarf(classificacao: string): boolean {
  const n = normFiscal(classificacao);
  if (!n) return true;
  if (n === "isento") return false;
  return true;
}

export function mapaTiposIrpfm(db: Awaited<ReturnType<typeof getDb>>): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const r of consultar(db, `SELECT nome, classificacao_irpfm FROM tipos_rendimento`)) {
    const nome = normFiscal(str(campo(r, "nome")));
    if (nome) mapa.set(nome, str(campo(r, "classificacao_irpfm")));
  }
  return mapa;
}

export function classificacaoDoTipo(mapa: Map<string, string>, tipo: string): string | null {
  const n = normFiscal(tipo);
  if (!n) return null;
  const direta = mapa.get(n);
  if (direta != null) return direta;
  let melhor: { tam: number; c: string } | null = null;
  for (const [nome, c] of mapa) {
    if (nome.length < 6) continue;
    if (n.includes(nome) || nome.includes(n)) {
      if (!melhor || nome.length > melhor.tam) melhor = { tam: nome.length, c };
    }
  }
  return melhor?.c ?? null;
}

/**
 * Obrigatório e Neutro entram na base. Neutro já teve retenção: o valor sobe o teto e o IR retido vira crédito, sem pagar de novo.
 * Isento e Excluído do limite ficam fora. Sem tipo cadastrado, vale a classificação da linha ou o valor já gravado.
 */
export function valorPelaClassificacao(
  mapa: Map<string, string>,
  tipo: string,
  gravada: string,
  armazenado: number,
  fallback = armazenado,
): { classificacao: string; entra: boolean; valor: number } {
  const classificacao = classificacaoDoTipo(mapa, tipo) ?? gravada.trim();
  if (!classificacao) return { classificacao: "", entra: Math.abs(armazenado) > 0.004, valor: armazenado };
  if (!entraNaBaseIrpfm(classificacao)) return { classificacao, entra: false, valor: 0 };
  const valor = Math.abs(armazenado) > 0.004 ? armazenado : fallback;
  return { classificacao, entra: Math.abs(valor) > 0.004, valor };
}

/** Tipo Isento ou Excluído grava zero. Neutro e Obrigatório gravam o bruto: ele sobe a base e o IR retido fica só como crédito. */
export function computavelParaGravar(
  db: Awaited<ReturnType<typeof getDb>>,
  tipo: string,
  liquido: number,
): { classificacao: string; valor: number } {
  const c = classificacaoDoTipo(mapaTiposIrpfm(db), tipo) ?? "";
  if (c && !entraNaBaseIrpfm(c)) return { classificacao: c, valor: 0 };
  return { classificacao: c, valor: liquido };
}

function campo(row: LinhaSql, nome: string): unknown {
  if (row[nome] != null) return row[nome];
  const alvo = nome.toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (k.toLowerCase() === alvo) return v;
  }
  return null;
}

function parseIso(iso: unknown): { ano: number; mes: number } | null {
  const s = str(iso).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return { ano: Number(s.slice(0, 4)), mes: Number(s.slice(5, 7)) };
}

/** Tabela mensal simplificada do carnê-leão (GC internacional), como no Excel. */
export function impostoCarneLeao(gc: number): number {
  if (gc <= 0) return 0;
  let ir = 0;
  if (gc <= 2259.2) ir = 0;
  else if (gc <= 2826.65) ir = gc * 0.075 - 169.44;
  else if (gc <= 3751.05) ir = gc * 0.15 - 381.44;
  else if (gc <= 4664.68) ir = gc * 0.225 - 662.77;
  else ir = gc * 0.275 - 896;
  return Math.max(0, ir - 479);
}

export function aliquotaIrpfm(baseAcum: number, isentoAte: number, rampaAte: number, aliqMax: number): number {
  if (baseAcum <= isentoAte) return 0;
  if (baseAcum >= rampaAte) return aliqMax;
  return ((baseAcum - isentoAte) / (rampaAte - isentoAte)) * aliqMax;
}

export type LinhaMotor = {
  mes: number;
  nome: string;
  distLucros: number;
  demaisComputaveis: number;
  gcObrigatorio: number;
  baseMensal: number;
  baseAcumulada: number;
  creditoRendimentos: number;
  creditoDarfGc: number;
  creditoMensal: number;
  creditoAcumulado: number;
  aliquotaEfetiva: number;
  impostoTeorico: number;
  escudoFiscal: number;
  tetoAdicional: number;
};

export type LinhaDarf = {
  mes: number;
  nome: string;
  gcNacional: number;
  vendasNacionais: number;
  isento20k: boolean;
  darfNacional: number;
  gcFii: number;
  darfFii: number;
  gcInternacional: number;
  darfInternacional: number;
  gcDay: number;
  darfDay: number;
  gcVeiculo: number;
  darfVeiculo: number;
  darfOutros: number;
  darfGcap: number;
  darfCarne: number;
  darfGerado: number;
  darfPago: number;
  aPagar: number;
  prazo: string;
  status: "Não Aplicável" | "Pago" | "Pendente";
};

export type OrigemCalculo = {
  mes: number;
  data: string;
  origem: string;
  ativo: string;
  detalhe: string;
  valor: number;
};

export type ResumoIrpf = {
  ano: number;
  mesAtual: number;
  mesesRestantes: number;
  isentoAte: number;
  rampaAte: number;
  aliqMax: number;
  darfCodigo: string;
  isencaoMensal: number;
  baseComputavelAcum: number;
  creditoAcumulado: number;
  aliquotaEfetiva: number;
  impostoTeorico: number;
  escudoFiscal: number;
  jaDistribuidoMes: number;
  tetoAdicionalMes: number;
  headroom: number;
  limiteMensalDistribuicao: number;
  rendimentosTotais: number;
  naoTributaveis: number;
  pctComputaveis: number | null;
  aportesAno: number;
  resgatesAno: number;
  gcNacionalAno: number;
  gcInternacionalAno: number;
  darfGeradoAno: number;
  darfPagoAno: number;
  darfPendente: number;
  impostoGerado: number;
  creditoAbatimento: number;
  aPagarDeclaracao: number;
  impostoExterior: number;
  creditoExterior: number;
  redutor16b: number;
  motor: LinhaMotor[];
  darf: LinhaDarf[];
  origens: OrigemCalculo[];
};

function ultimoDiaProximoMes(ano: number, mes: number): string {
  return ultimoDiaUtilSeguinte(ano, mes);
}

function lerConfig(db: Awaited<ReturnType<typeof getDb>>): {
  ano: number;
  isentoAte: number;
  rampaAte: number;
  aliqMax: number;
  darfCodigo: string;
  isencaoMensal: number;
  aliqPj: number;
} {
  const linhas = consultar(db, "SELECT chave, valor FROM configuracoes");
  const mapa = new Map<string, string>();
  for (const r of linhas) {
    mapa.set(str(campo(r, "chave")), str(campo(r, "valor")));
  }
  const agora = new Date();
  return {
    ano: Number(mapa.get("ano_corrente")) || agora.getFullYear(),
    isentoAte: Number(mapa.get("irpfm_isento_ate")) || 600_000,
    rampaAte: Number(mapa.get("irpfm_rampa_ate")) || 1_200_000,
    aliqMax: Number(mapa.get("irpfm_aliquota_max")) || 0.1,
    darfCodigo: mapa.get("darf_codigo") || "6015",
    isencaoMensal: Number(mapa.get("darf_isencao_mensal")) || 20_000,
    aliqPj: Number(mapa.get("aliq_efetiva_pj")) || 0,
  };
}

export async function calcularMotorMensal(anoForcado?: number): Promise<ResumoIrpf> {
  await garantirImportacaoInicial();
  const db = await getDb();
  const cfg = lerConfig(db);
  const ano = anoForcado ?? cfg.ano;
  const agora = new Date();
  const mesAtual = agora.getFullYear() === ano ? agora.getMonth() + 1 : 12;
  const mesesRestantes = Math.max(1, 12 - mesAtual + 1);

  const mapaTipos = mapaTiposIrpfm(db);
  const rendimentos = consultar(
    db,
    `SELECT data, tipo, ticker, descricao, origem, moeda, valor_bruto_orig, cotacao,
            valor_computavel_irpfm, ir_retido, valor_bruto_brl, valor_liquido, classificacao_irpfm
     FROM rendimentos
     WHERE deleted_at IS NULL OR TRIM(CAST(deleted_at AS TEXT)) = ''`,
  );
  const ptax = new Map<string, { compra: number; venda: number }>();
  for (const r of consultar(db, `SELECT data, moeda, cotacao_compra, cotacao_venda FROM cotacoes_cambio`)) {
    const venda = num(campo(r, "cotacao_venda"));
    const compra = num(campo(r, "cotacao_compra")) || venda;
    if (venda <= 0) continue;
    ptax.set(`${str(campo(r, "data")).slice(0, 10)}|${str(campo(r, "moeda")).toUpperCase()}`, { compra, venda });
  }
  const ptaxDia = (data: string, moeda: string) => ptax.get(`${data.slice(0, 10)}|${moeda.toUpperCase()}`);

  const transacoes = consultar(
    db,
    `SELECT data, tipo_operacao, categoria, origem, ticker, classif_irpfm, ganho_capital_brl, valor_brl
     FROM transacoes
     WHERE deleted_at IS NULL OR TRIM(CAST(deleted_at AS TEXT)) = ''`,
  );
  const pagosDarf = consultar(db, `SELECT ano, mes, imposto, pago FROM darf_gc`);

  const pagoPorMes = new Map<number, number>();
  for (const r of pagosDarf) {
    if (num(campo(r, "ano")) !== ano) continue;
    const mes = num(campo(r, "mes"));
    const valor = num(campo(r, "pago")) ? num(campo(r, "imposto")) : 0;
    // A aba IMPOSTO usa a coluna K como valor pago digitado. Se "pago" for flag, soma o imposto.
    pagoPorMes.set(mes, (pagoPorMes.get(mes) ?? 0) + (num(campo(r, "pago")) > 1 ? num(campo(r, "pago")) : valor));
  }

  const dist = Array(13).fill(0);
  const demais = Array(13).fill(0);
  const irRetido = Array(13).fill(0);
  const aluguelMes = Array(13).fill(0);
  const carneAntigo = Array(13).fill(0);
  let rendimentosTotais = 0;
  const origens: OrigemCalculo[] = [];
  const itensExt: { mes: number; valor: number; irFora: number; entraBase: boolean }[] = [];
  const dividendos: { mes: number; ticker: string; bruto: number; ir: number; data: string }[] = [];

  for (const r of rendimentos) {
    const dt = parseIso(campo(r, "data"));
    if (!dt || dt.ano !== ano) continue;
    const armazenado = num(campo(r, "valor_computavel_irpfm"));
    const bruto = num(campo(r, "valor_bruto_brl"));
    const ir = num(campo(r, "ir_retido"));
    const fallback = bruto || num(campo(r, "valor_liquido"));
    const regra = valorPelaClassificacao(
      mapaTipos,
      str(campo(r, "tipo")),
      str(campo(r, "classificacao_irpfm")),
      armazenado,
      fallback,
    );
    const dataIso = str(campo(r, "data")).slice(0, 10);
    const tipoRend = str(campo(r, "tipo"));
    const internacional = ehAplicacaoExterior(str(campo(r, "origem")), tipoRend);
    const moeda = str(campo(r, "moeda")).toUpperCase() || "BRL";
    const valorOrig = num(campo(r, "valor_bruto_orig"));
    let brutoEfetivo = bruto;
    let irEfetivo = ir;
    let notaPtax = "";
    if (internacional && moeda !== "BRL" && valorOrig > 0.004) {
      const taxa = ptaxDia(dataIso, moeda);
      if (taxa) {
        brutoEfetivo = valorOrig * taxa.venda;
        const cotacaoUsada = num(campo(r, "cotacao")) || (bruto > 0 ? bruto / valorOrig : 0);
        const irOrig = cotacaoUsada > 0 ? ir / cotacaoUsada : 0;
        irEfetivo = irOrig * taxa.compra;
        notaPtax = `PTAX venda no rendimento e PTAX compra no imposto pago fora.`;
      } else {
        notaPtax = "Sem PTAX desse dia. Vale o valor em R$ já lançado.";
      }
    }
    if (!entraIrpfmNaData(dataIso)) {
      regra.entra = false;
      regra.valor = 0;
    }
    let t = regra.entra ? (notaPtax.startsWith("PTAX") ? brutoEfetivo : regra.valor) : 0;
    if (/vgbl/i.test(tipoRend)) {
      const principal = principalInformado(str(campo(r, "descricao")));
      if (principal > 0) t = regra.entra ? Math.max(0, brutoEfetivo - principal) : 0;
    }
    const liquido = brutoEfetivo - irEfetivo;
    if (regra.entra && irEfetivo > 0.004 && brutoEfetivo > t + 0.004 && Math.abs(t - liquido) < 0.06) t = brutoEfetivo;
    rendimentosTotais += bruto;
    if (regra.entra && str(campo(r, "tipo")) === TIPO_CONSULTORIO) dist[dt.mes] += t;
    else if (regra.entra) demais[dt.mes] += t;
    if (regra.entra && Math.abs(t) > 0.004) {
      origens.push({
        mes: dt.mes,
        data: str(campo(r, "data")).slice(0, 10),
        origem: str(campo(r, "tipo")) === TIPO_CONSULTORIO ? "Distribuição" : "Rendimento",
        ativo: str(campo(r, "ticker")) || "—",
        detalhe: [
          str(campo(r, "origem")) || "Nacional",
          str(campo(r, "tipo")) || str(campo(r, "descricao")) || "Rendimento",
          regra.classificacao,
          notaPtax,
          normFiscal(regra.classificacao) === "neutro" ? "entra na base; IR retido vira crédito" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        valor: t,
      });
    } else if (!regra.entra && (Math.abs(armazenado) > 0.004 || Math.abs(fallback) > 0.004)) {
      origens.push({
        mes: dt.mes,
        data: str(campo(r, "data")).slice(0, 10),
        origem: "Fora da base",
        ativo: str(campo(r, "ticker")) || "—",
        detalhe: `Não entra no IRPFM · ${regra.classificacao || str(campo(r, "tipo")) || "sem classificação"}`,
        valor: 0,
      });
    }
    if (regra.entra && !internacional) irRetido[dt.mes] += irEfetivo;
    if (internacional && dataIso >= INICIO_EXTERIOR_15) {
      itensExt.push({ mes: dt.mes, valor: Math.max(0, brutoEfetivo), irFora: Math.max(0, irEfetivo), entraBase: regra.entra });
    } else if (internacional && /dividendo|juros/i.test(tipoRend)) {
      carneAntigo[dt.mes] += Math.max(0, bruto);
    }
    if (/aluguel/i.test(tipoRend) && /im[oó]vel/i.test(tipoRend)) aluguelMes[dt.mes] += Math.max(0, bruto);
    if (/dividendo/i.test(tipoRend) && !internacional) {
      dividendos.push({
        mes: dt.mes,
        ticker: (str(campo(r, "ticker")) || "—").toUpperCase(),
        bruto: Math.max(0, bruto),
        ir: Math.max(0, irEfetivo),
        data: dataIso,
      });
    }
  }

  const jaLiquidado = new Set(
    rendimentos
      .filter((r) => /liquida/i.test(str(campo(r, "descricao"))))
      .map((r) => `${str(campo(r, "data")).slice(0, 10)}|${str(campo(r, "ticker")).toUpperCase()}`),
  );
  for (const r of consultar(
    db,
    `SELECT data_resgate, valor_liq_recebido, valor_resgatado, valor_aplicado, ir_pago, isencao_ir, irpfm,
            COALESCE(NULLIF(TRIM(ticker), ''), NULLIF(TRIM(nome), ''), '') AS ticker
     FROM renda_fixa
     WHERE status = 'Resgatado' AND data_resgate IS NOT NULL AND TRIM(data_resgate) <> ''
       AND (deleted_at IS NULL OR TRIM(CAST(deleted_at AS TEXT)) = '')`,
  )) {
    const dt = parseIso(campo(r, "data_resgate"));
    if (!dt || dt.ano !== ano) continue;
    const dia = str(campo(r, "data_resgate")).slice(0, 10);
    const ticker = str(campo(r, "ticker")).toUpperCase();
    if (jaLiquidado.has(`${dia}|${ticker}`)) continue;
    if (num(campo(r, "isencao_ir")) === 1) continue;
    const flag = normFiscal(str(campo(r, "irpfm")));
    if (flag.startsWith("nao") || flag === "isento" || flag.includes("exclu")) continue;
    const tipoRf = classificacaoDoTipo(mapaTipos, "Renda Fixa - Rendimento");
    if (tipoRf && !entraNaBaseIrpfm(tipoRf)) continue;
    if (!entraIrpfmNaData(dia)) continue;
    const liq = num(campo(r, "valor_liq_recebido")) || num(campo(r, "valor_resgatado"));
    const apl = num(campo(r, "valor_aplicado"));
    const ir = num(campo(r, "ir_pago"));
    const lucro = Math.max(0, liq - apl);
    const bruto = lucro + Math.max(0, ir);
    if (bruto <= 0.004) continue;
    demais[dt.mes] += bruto;
    irRetido[dt.mes] += Math.max(0, ir);
    origens.push({
      mes: dt.mes,
      data: dia,
      origem: "Renda fixa",
      ativo: ticker || "—",
      detalhe: "Lucro na liquidação",
      valor: bruto,
    });
    jaLiquidado.add(`${dia}|${ticker}`);
  }

  for (const r of consultar(
    db,
    `SELECT m.data AS data, m.tipo AS tipo, m.rendimento AS rendimento, m.ir AS ir, f.nome AS nome
     FROM fundos_movimentos m
     JOIN fundos f ON f.id = m.fundo_id
     WHERE m.tipo IN ('Resgate', 'Come-cotas')`,
  )) {
    const dt = parseIso(campo(r, "data"));
    if (!dt || dt.ano !== ano) continue;
    const nomeFundo = str(campo(r, "nome"));
    if (fundoForaDoIrpfm(nomeFundo)) {
      origens.push({
        mes: dt.mes,
        data: str(campo(r, "data")).slice(0, 10),
        origem: "Fundo",
        ativo: nomeFundo || "—",
        detalhe: "Fundo da lista de exclusão. Fora do IRPFM.",
        valor: 0,
      });
      continue;
    }
    if (!entraIrpfmNaData(str(campo(r, "data")).slice(0, 10))) continue;
    const ganho = num(campo(r, "rendimento"));
    const ir = Math.max(0, num(campo(r, "ir")));
    if (ganho <= 0.004 && ir <= 0.004) continue;
    const bruto = Math.max(0, ganho);
    demais[dt.mes] += bruto;
    irRetido[dt.mes] += ir;
    origens.push({
      mes: dt.mes,
      data: str(campo(r, "data")).slice(0, 10),
      origem: str(campo(r, "tipo")) === "Come-cotas" ? "Come-cotas" : "Fundo",
      ativo: str(campo(r, "nome")) || "—",
      detalhe: "Ganho entra na base do IRPFM. O IR já retido vira crédito.",
      valor: bruto,
    });
  }

  const gcObrig = Array(13).fill(0);
  const gcNac = Array(13).fill(0);
  const vendasNac = Array(13).fill(0);
  const gcFii = Array(13).fill(0);
  const gcIntl = Array(13).fill(0);
  let aportesAno = 0;
  let resgatesAno = 0;
  let gcNacionalAno = 0;
  let gcInternacionalAno = 0;

  for (const r of transacoes) {
    const dt = parseIso(campo(r, "data"));
    if (!dt) continue;
    const tipo = str(campo(r, "tipo_operacao"));
    const origem = str(campo(r, "origem"));
    const categoria = str(campo(r, "categoria"));
    const classif = str(campo(r, "classif_irpfm"));
    const gc = num(campo(r, "ganho_capital_brl"));
    const valor = num(campo(r, "valor_brl"));
    if (dt.ano !== ano) continue;

    const custoImovel = entraNoCustoImovel(tipo) && tipo !== "Doação recebida" && tipo !== "Herança";
    if (tipo === "Compra" || custoImovel) {
      aportesAno += valor;
    }
    if (tipo === "Venda" || (ehImovel(categoria) && ehSaidaImovel(tipo))) {
      resgatesAno += valor;
      gcNacionalAno += origem === "Internacional" ? 0 : gc;
      gcInternacionalAno += origem === "Internacional" ? gc : 0;
    }

    if (ehImovel(categoria) && (ehSaidaImovel(tipo) || tipo === "Venda")) {
      origens.push({
        mes: dt.mes,
        data: str(campo(r, "data")).slice(0, 10),
        origem: "Imóvel",
        ativo: str(campo(r, "ticker")) || "—",
        detalhe: "Fora do IRPFM. O ganho de capital é apurado à parte.",
        valor: 0,
      });
      continue;
    }
    if (tipo === "Venda") {
      const entra = entraIrpfmNaData(str(campo(r, "data")).slice(0, 10)) && entraNaBaseIrpfm(classif);
      if (Math.abs(gc) > 0.004 || !entra) {
        origens.push({
          mes: dt.mes,
          data: str(campo(r, "data")).slice(0, 10),
          origem: origem === "Internacional" ? "Venda internacional" : "Venda",
          ativo: str(campo(r, "ticker")) || categoria || "—",
          detalhe: entra
            ? `${origem || "Nacional"} · ${categoria || "ganho"}${normFiscal(classif) === "neutro" ? " · entra na base; imposto já recolhido vira crédito" : ""}`
            : normFiscal(classif).startsWith("exclu")
              ? `Fora do teto do IRPFM · segue no DARF · ${classif}`
              : `Não entra no IRPFM · ${classif || "sem classificação"}`,
          valor: entra ? gc : 0,
        });
      }
      if (origem === "Nacional") {
        const tickerUp = str(campo(r, "ticker")).toUpperCase();
        const blob = `${tipo} ${categoria} ${tickerUp}`.toLowerCase();
        const foraDaIsencao =
          categoria === "Fundos Imobiliários" ||
          categoria === "Veículos" ||
          categoria === "Veiculo" ||
          /fiagro|bdr|etf|op[cç]|ouro|\btermo\b|day/.test(blob) ||
          /(?:32|33|34|35|39)$/.test(tickerUp);
        if (!foraDaIsencao) vendasNac[dt.mes] += valor;
      }
    }
  }

  const ficha = await fichaPrejuizo(ano, cfg.isencaoMensal);
  const dayMes = Array(13).fill(0);
  const outrosMes = Array(13).fill(0);
  const credGc = Array(13).fill(0);
  const isentoAcoes = Array(13).fill(false);
  let ganhoExt = 0;
  let ganhoExtBase = 0;
  for (const linha of ficha) {
    if (linha.cesta === "acoes") {
      gcNac[linha.mes] = linha.tributavel;
      isentoAcoes[linha.mes] = linha.isento;
    }
    if (linha.cesta === "fii") gcFii[linha.mes] = linha.tributavel;
    if (linha.cesta === "exterior") {
      gcIntl[linha.mes] = linha.tributavel;
      ganhoExt += linha.tributavel;
      ganhoExtBase += linha.irpfm;
    }
    if (linha.cesta === "daytrade") dayMes[linha.mes] = linha.tributavel;
    if (linha.cesta !== "acoes" && linha.cesta !== "fii" && linha.cesta !== "exterior" && linha.cesta !== "daytrade") {
      outrosMes[linha.mes] += Math.max(0, linha.tributavel) * aliquotaDarfCesta(linha.cesta);
    }
    if (linha.cesta !== "exterior") credGc[linha.mes] += linha.irpfm * aliquotaDarfCesta(linha.cesta);
    gcObrig[linha.mes] += linha.irpfm;
    if (linha.compensado > 0.004) {
      origens.push({
        mes: linha.mes,
        data: `${ano}-${String(linha.mes).padStart(2, "0")}-01`,
        origem: "Prejuízo compensado",
        ativo: linha.cesta,
        detalhe: "Abate só o ganho da mesma cesta. Não reduz outras rendas e não é crédito de imposto.",
        valor: -linha.compensado,
      });
    }
  }

  let impostoExterior = 0;
  let creditoExterior = 0;
  for (const item of itensExt) {
    const devido = Math.max(0, item.valor) * 0.15;
    impostoExterior += devido;
    creditoExterior += creditoImpostoExterior(item.valor, item.irFora);
    if (item.entraBase) irRetido[item.mes] += devido;
  }
  if (ano >= 2024) {
    impostoExterior += ganhoExt * 0.15;
    if (ganhoExtBase > 0) {
      const parcela = ganhoExtBase * 0.15;
      irRetido[12] += parcela;
    }
  }

  const gruposDiv = new Map<string, { mes: number; bruto: number; ir: number; data: string; ticker: string }>();
  for (const d of dividendos) {
    const chave = `${d.mes}|${d.ticker}`;
    const g = gruposDiv.get(chave) ?? { mes: d.mes, bruto: 0, ir: 0, data: d.data, ticker: d.ticker };
    g.bruto += d.bruto;
    g.ir += d.ir;
    gruposDiv.set(chave, g);
  }
  for (const g of gruposDiv.values()) {
    const extra = Math.max(0, retencaoDividendo(g.bruto, g.data) - g.ir);
    if (extra <= 0.004) continue;
    irRetido[g.mes] += extra;
    origens.push({
      mes: g.mes,
      data: g.data,
      origem: "Dividendo",
      ativo: g.ticker,
      detalhe: "Crédito de 10% sobre o que passou de R$ 50 mil no mês, na mesma empresa.",
      valor: extra,
    });
  }

  const alienacoes: { mes: number; nome: string; valor: number; ganho: number; data: string; nota: string }[] = [];
  const porImovel = new Map<string, LinhaSql[]>();
  for (const r of transacoes) {
    if (!ehImovel(str(campo(r, "categoria")))) continue;
    const nome = str(campo(r, "ticker")).toUpperCase() || "IMÓVEL";
    const lista = porImovel.get(nome) ?? [];
    lista.push(r);
    porImovel.set(nome, lista);
  }
  for (const [nome, lista] of porImovel) {
    const ordenada = [...lista].sort((a, b) => str(campo(a, "data")).localeCompare(str(campo(b, "data"))));
    for (const venda of ordenada) {
      const tipo = str(campo(venda, "tipo_operacao"));
      if (!(ehSaidaImovel(tipo) || tipo === "Venda")) continue;
      const dia = str(campo(venda, "data")).slice(0, 10);
      if (!dia.startsWith(String(ano))) continue;
      let custo = 0;
      let aquisicao = dia;
      for (const c of ordenada) {
        const d = str(campo(c, "data")).slice(0, 10);
        if (d > dia) continue;
        const tp = str(campo(c, "tipo_operacao"));
        if (!entraNoCustoImovel(tp)) continue;
        custo += Math.abs(num(campo(c, "valor_brl")));
        if (d < aquisicao) aquisicao = d;
      }
      const valor = Math.abs(num(campo(venda, "valor_brl")));
      const red = reduzirGanhoImovel(valor - custo, aquisicao, dia);
      alienacoes.push({ mes: Number(dia.slice(5, 7)), nome, valor, ganho: red.tributavel, data: dia, nota: red.nota });
    }
  }
  const vendasVeiculo = await ganhosVeiculoNoAno(ano);
  for (const v of vendasVeiculo) {
    alienacoes.push({
      mes: v.mes,
      nome: v.nome,
      valor: v.valor,
      ganho: v.ganho,
      data: v.data,
      nota: "Veículo. Não entra no IRPFM.",
    });
  }
  const vendasMoeda = consultar(
    db,
    `SELECT data, moeda, quantidade, custo_brl, cotacao, valor_destino, descricao
     FROM caixa_cambio
     WHERE tipo = 'Venda' AND data >= ? AND data < ?`,
    [`${ano}-01-01`, `${ano + 1}-01-01`],
  );
  let usdAlienado = 0;
  let usdDesconhecido = false;
  const ganhosMoeda: { mes: number; nome: string; valor: number; ganho: number; data: string }[] = [];
  for (const r of vendasMoeda) {
    const qtd = num(campo(r, "quantidade"));
    const recebido = num(campo(r, "valor_destino")) || qtd * num(campo(r, "cotacao"));
    const ganho = recebido - num(campo(r, "custo_brl"));
    const dia = str(campo(r, "data")).slice(0, 10);
    const moeda = str(campo(r, "moeda")).toUpperCase() || "USD";
    if (moeda === "USD") usdAlienado += qtd;
    else {
      const taxaMoeda = ptaxDia(dia, moeda);
      const taxaUsd = ptaxDia(dia, "USD");
      if (taxaMoeda && taxaUsd && taxaUsd.venda > 0) usdAlienado += (qtd * taxaMoeda.venda) / taxaUsd.venda;
      else usdDesconhecido = true;
    }
    if (ganho <= 0.004) continue;
    ganhosMoeda.push({ mes: Number(dia.slice(5, 7)), nome: moeda, valor: qtd, ganho, data: dia });
  }
  const cambioIsento = !usdDesconhecido && usdAlienado <= 5000 + EPS && ganhosMoeda.length > 0;
  if (cambioIsento && ganhosMoeda.length) {
    origens.push({
      mes: ganhosMoeda[0].mes,
      data: ganhosMoeda[0].data,
      origem: "Câmbio",
      ativo: "USD",
      detalhe: "Variação de moeda em espécie até US$ 5 mil no ano. Isenta.",
      valor: 0,
    });
  }

  const gcapImposto = Array(13).fill(0);
  const gcapGanho = Array(13).fill(0);
  for (let mes = 1; mes <= 12; mes++) {
    const doMes = alienacoes.filter((a) => a.mes === mes);
    if (!doMes.length) continue;
    const ap = apurarGcapDoMes(doMes.map((a): AlienacaoMes => ({ nome: a.nome, valor: a.valor, ganho: a.ganho })));
    gcapImposto[mes] = ap.imposto;
    gcapGanho[mes] = ap.ganho;
    for (const a of doMes) {
      origens.push({
        mes,
        data: a.data,
        origem: "Ganho de capital",
        ativo: a.nome,
        detalhe: ap.isento ? "Isento. Único bem do mês até R$ 35 mil." : `${a.nota} Fora do IRPFM.`,
        valor: 0,
      });
    }
  }
  if (!cambioIsento) {
    const ganhoPorMes = Array(13).fill(0);
    for (const g of ganhosMoeda) {
      ganhoPorMes[g.mes] += g.ganho;
      origens.push({
        mes: g.mes,
        data: g.data,
        origem: "Câmbio",
        ativo: g.nome,
        detalhe: "Variação de moeda acima de US$ 5 mil no ano. Ganho de capital, fora do IRPFM.",
        valor: 0,
      });
    }
    for (let mes = 1; mes <= 12; mes++) {
      if (ganhoPorMes[mes] <= 0.004) continue;
      gcapGanho[mes] += ganhoPorMes[mes];
      gcapImposto[mes] = impostoGcap(gcapGanho[mes]);
    }
  }
  const carneMes = Array(13).fill(0);
  for (let mes = 1; mes <= 12; mes++) {
    carneMes[mes] = impostoCarneLeao(Math.max(0, aluguelMes[mes]));
    if (ano < 2024) carneMes[mes] += impostoCarneLeao(Math.max(0, carneAntigo[mes]));
  }

  const motor: LinhaMotor[] = [];
  let baseAcum = 0;
  let credAcum = 0;

  for (let mes = 1; mes <= 12; mes++) {
    const baseMensal = dist[mes] + demais[mes] + gcObrig[mes];
    baseAcum += baseMensal;
    const credDarf = credGc[mes];
    const credMes = irRetido[mes] + credDarf;
    credAcum += credMes;
    const aliq = aliquotaIrpfm(baseAcum, cfg.isentoAte, cfg.rampaAte, cfg.aliqMax);
    const imposto = baseAcum * aliq;
    const escudo = credAcum - imposto;
    const teto = escudo > EPS ? cfg.isentoAte - baseAcum + dist[mes] + escudo / cfg.aliqMax : 0;
    motor.push({
      mes,
      nome: MESES_CURTOS[mes - 1],
      distLucros: dist[mes],
      demaisComputaveis: demais[mes],
      gcObrigatorio: gcObrig[mes],
      baseMensal,
      baseAcumulada: baseAcum,
      creditoRendimentos: irRetido[mes],
      creditoDarfGc: credDarf,
      creditoMensal: credMes,
      creditoAcumulado: credAcum,
      aliquotaEfetiva: aliq,
      impostoTeorico: imposto,
      escudoFiscal: escudo,
      tetoAdicional: teto,
    });
  }

  const darf: LinhaDarf[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const isento20k = Boolean(isentoAcoes[mes]);
    const darfNacional = Math.max(0, gcNac[mes]) * 0.15;
    const darfFii = Math.max(0, gcFii[mes]) * 0.2;
    const darfInternacional = ano < 2024 ? impostoGcap(Math.max(0, gcIntl[mes])) : 0;
    const darfDay = dayMes[mes] * 0.2;
    const darfVeiculo = 0;
    const darfOutros = outrosMes[mes];
    const darfGcap = gcapImposto[mes];
    const darfCarne = carneMes[mes];
    const gerado = darfNacional + darfFii + darfInternacional + darfDay + darfOutros + darfGcap + darfCarne;
    const pago = pagoPorMes.get(mes) ?? 0;
    const aPagar = Math.max(0, gerado - pago);
    let status: LinhaDarf["status"] = "Não Aplicável";
    if (gerado > EPS) status = pago + EPS >= gerado ? "Pago" : "Pendente";
    darf.push({
      mes,
      nome: MESES_CURTOS[mes - 1],
      gcNacional: gcNac[mes],
      vendasNacionais: vendasNac[mes],
      isento20k,
      darfNacional,
      gcFii: gcFii[mes],
      darfFii,
      gcInternacional: gcIntl[mes],
      darfInternacional,
      gcDay: dayMes[mes],
      darfDay,
      gcVeiculo: gcapGanho[mes],
      darfVeiculo,
      darfOutros,
      darfGcap,
      darfCarne,
      darfGerado: gerado,
      darfPago: pago,
      aPagar,
      prazo: ultimoDiaProximoMes(ano, mes),
      status,
    });
  }

  const ytd = motor[11];
  const atual = motor[mesAtual - 1];
  const darfGeradoAno = darf.reduce((s, l) => s + l.darfGerado, 0);
  const darfPagoAno = darf.reduce((s, l) => s + l.darfPago, 0);
  const darfPendente = darf.reduce((s, l) => s + l.aPagar, 0);
  const distribuido = dist.reduce((s: number, v: number) => s + v, 0);
  const redutor = redutor16b(distribuido, cfg.aliqPj, ytd.aliquotaEfetiva);
  const irpfmDevido = Math.max(0, ytd.impostoTeorico - redutor);
  if (redutor > 0.004) {
    origens.push({
      mes: 12,
      data: `${ano}-12-31`,
      origem: "Redutor 16-B",
      ativo: "Consultório",
      detalhe: "A soma da alíquota da empresa com o IRPFM passou de 34%. O excesso foi abatido.",
      valor: -redutor,
    });
  }
  const aPagarExterior = Math.max(0, impostoExterior - creditoExterior);
  const aPagarIrpfm = Math.max(0, irpfmDevido - ytd.creditoAcumulado);
  const headroom = Math.max(0, cfg.isentoAte - ytd.baseAcumulada);

  return {
    ano,
    mesAtual,
    mesesRestantes,
    isentoAte: cfg.isentoAte,
    rampaAte: cfg.rampaAte,
    aliqMax: cfg.aliqMax,
    darfCodigo: cfg.darfCodigo,
    isencaoMensal: cfg.isencaoMensal,
    baseComputavelAcum: ytd.baseAcumulada,
    creditoAcumulado: ytd.creditoAcumulado,
    aliquotaEfetiva: ytd.aliquotaEfetiva,
    impostoTeorico: irpfmDevido,
    escudoFiscal: ytd.creditoAcumulado - irpfmDevido,
    jaDistribuidoMes: atual.distLucros,
    tetoAdicionalMes: atual.tetoAdicional,
    headroom,
    limiteMensalDistribuicao: headroom / mesesRestantes,
    rendimentosTotais,
    naoTributaveis: rendimentosTotais - ytd.baseAcumulada,
    pctComputaveis: rendimentosTotais ? ytd.baseAcumulada / rendimentosTotais : null,
    aportesAno,
    resgatesAno,
    gcNacionalAno,
    gcInternacionalAno,
    darfGeradoAno,
    darfPagoAno,
    darfPendente,
    impostoGerado: irpfmDevido + darfGeradoAno + impostoExterior,
    creditoAbatimento: ytd.creditoAcumulado,
    aPagarDeclaracao: aPagarExterior + aPagarIrpfm,
    impostoExterior,
    creditoExterior,
    redutor16b: redutor,
    motor,
    darf,
    origens: origens.sort((a, b) => a.mes - b.mes || a.data.localeCompare(b.data)),
  };
}
