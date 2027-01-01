import { consultar, executar, getDb, salvarDb } from "@/lib/financeiro/db";
import { quantidadeNaData } from "@/services/historico-quantidade-service";
import { aliquotaJcp, retencaoDividendo } from "@/lib/financeiro/regras-ir";
import { lancarExtratoBancario } from "@/services/lancamento-service";
import { reconstruirPosicoes } from "@/utils/import-excel";

export type ProventoProgramado = {
  ticker: string;
  tipo: string;
  dataCom: string;
  dataAprovacao: string | null;
  dataPagamento: string | null;
  valorCota: number;
  quantidade: number;
  previsto: number;
  fonte: string;
  chave: string;
};

const BOLSA = new Set(["Ações", "ETF Brasil", "BDR", "Fundos Imobiliários"]);

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}

function garantirAnuncio(db: Awaited<ReturnType<typeof getDb>>): void {
  const cols = consultar(db, `PRAGMA table_info(proventos_programados)`).map((r) => String(r.name));
  if (!cols.includes("data_aprovacao")) {
    executar(db, `ALTER TABLE proventos_programados ADD COLUMN data_aprovacao TEXT`);
  }
  if (!cols.includes("situacao")) {
    executar(db, `ALTER TABLE proventos_programados ADD COLUMN situacao TEXT NOT NULL DEFAULT 'anunciado'`);
  }
}

export async function listarProgramados(): Promise<ProventoProgramado[]> {
  const db = await getDb();
  garantirAnuncio(db);
  const dia = hoje();
  const linhas = consultar(
    db,
    `SELECT ticker, tipo, data_com, data_aprovacao, data_pagamento, valor_cota, fonte, chave
     FROM proventos_programados
     WHERE COALESCE(situacao, 'anunciado') <> 'lancado'
       AND (
         data_pagamento >= ?
         OR (data_pagamento IS NULL AND data_com >= ?)
         OR (data_pagamento IS NULL AND data_aprovacao >= ? AND data_com < data_aprovacao)
       )
     ORDER BY COALESCE(data_pagamento, data_com), ticker`,
    [dia, dia, dia],
  );
  const out: ProventoProgramado[] = [];
  for (const r of linhas) {
    const ticker = String(r.ticker);
    const dataCom = String(r.data_com);
    const valorCota = num(r.valor_cota);
    const qtd = quantidadeNaData(db, ticker, dataCom);
    if (qtd <= 1e-8) continue;
    out.push({
      ticker,
      tipo: String(r.tipo),
      dataCom,
      dataAprovacao: r.data_aprovacao ? String(r.data_aprovacao) : null,
      dataPagamento: r.data_pagamento ? String(r.data_pagamento) : null,
      valorCota,
      quantidade: qtd,
      previsto: qtd * valorCota,
      fonte: String(r.fonte ?? "B3"),
      chave: String(r.chave),
    });
  }
  return out;
}

type Pacote = {
  ticker?: string;
  eventos?: {
    tipo: string;
    dataCom: string;
    dataAprovacao?: string | null;
    dataPagamento: string | null;
    valorCota: number;
    fonte?: string;
  }[];
  aviso?: string | null;
  error?: string;
};

export async function atualizarProgramados(): Promise<{ gravados: number; avisos: string[] }> {
  const db = await getDb();
  const ativos = consultar(
    db,
    `SELECT t.ticker AS ticker, t.categoria AS categoria, t.qtd_acumulada AS qtd
     FROM transacoes t
     INNER JOIN (
       SELECT ticker AS tk, categoria AS cat, MAX(id) AS id FROM transacoes
       WHERE ticker IS NOT NULL GROUP BY UPPER(ticker), categoria
     ) u ON u.id = t.id
     WHERE COALESCE(t.qtd_acumulada, 0) > 1e-8`,
  );
  const tickers = [
    ...new Set(
      ativos
        .filter((r) => BOLSA.has(String(r.categoria ?? "")))
        .map((r) => String(r.ticker ?? "").trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  const avisos: string[] = [];
  const linhas: {
    ticker: string;
    tipo: string;
    dataCom: string;
    dataAprovacao: string | null;
    dataPagamento: string | null;
    valorCota: number;
    fonte: string;
  }[] = [];
  for (const ticker of tickers) {
    const r = await fetch(`/proxy/proventos-b3?ticker=${encodeURIComponent(ticker)}`);
    const json = (await r.json()) as Pacote;
    if (!r.ok || json.error) {
      avisos.push(`${ticker}: ${json.error || `HTTP ${r.status}`}`);
      continue;
    }
    if (json.aviso && !(json.eventos ?? []).length) avisos.push(`${ticker}: ${json.aviso}`);
    for (const e of json.eventos ?? []) {
      if (!e.dataCom || !(e.valorCota > 0)) continue;
      linhas.push({
        ticker,
        tipo: e.tipo || "Provento",
        dataCom: e.dataCom,
        dataAprovacao: e.dataAprovacao || null,
        dataPagamento: e.dataPagamento || null,
        valorCota: e.valorCota,
        fonte: e.fonte || "B3",
      });
    }
  }
  garantirAnuncio(db);
  const lancados = new Set(
    consultar(
      db,
      `SELECT chave FROM proventos_programados WHERE situacao = 'lancado'`,
    ).map((r) => String(r.chave)),
  );
  executar(db, `DELETE FROM proventos_programados WHERE fonte = 'B3' AND COALESCE(situacao, 'anunciado') <> 'lancado'`);
  for (const e of linhas) {
    const chave = `${e.ticker}|${e.tipo}|${e.dataCom}|${e.valorCota}`;
    if (lancados.has(chave)) continue;
    executar(
      db,
      `INSERT OR REPLACE INTO proventos_programados
        (ticker, tipo, data_com, data_aprovacao, data_pagamento, valor_cota, fonte, chave, situacao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'anunciado')`,
      [e.ticker, e.tipo, e.dataCom, e.dataAprovacao, e.dataPagamento, e.valorCota, e.fonte, chave],
    );
  }
  await salvarDb({ copia: false });
  return { gravados: linhas.length, avisos };
}

function tipoLancamento(tipo: string, categoria: string): string {
  if (tipo === "JCP") return "Ações - JCP";
  if (tipo === "Rendimento" || categoria.includes("Fundo")) return "Fundos Imobiliários - Dividendos";
  if (categoria.includes("ETF")) return "ETF Brasil - Dividendos";
  if (categoria.includes("BDR")) return "BDR's - Dividendos";
  return "Ações - Dividendos";
}

function irRetido(db: Awaited<ReturnType<typeof getDb>>, tipo: string, ticker: string, bruto: number, data: string): number {
  if (tipo === "JCP") return Math.round(bruto * aliquotaJcp(data) * 100) / 100;
  if (tipo !== "Dividendo") return 0;
  const mes = data.slice(0, 7);
  const ja = consultar(
    db,
    `SELECT COALESCE(SUM(valor_bruto_brl), 0) AS v FROM rendimentos
     WHERE UPPER(COALESCE(ticker, '')) = ? AND substr(data, 1, 7) = ? AND COALESCE(tipo, '') LIKE '%Dividendo%'`,
    [ticker, mes],
  );
  const antes = retencaoDividendo(num(ja[0]?.v), data);
  const depois = retencaoDividendo(num(ja[0]?.v) + bruto, data);
  return Math.round((depois - antes) * 100) / 100;
}

export async function confirmarProgramado(chave: string, contaId: number, dataPagamento: string): Promise<void> {
  if (!contaId) throw new Error("Escolha a conta que recebe.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPagamento)) throw new Error("Informe a data de pagamento.");
  const db = await getDb();
  garantirAnuncio(db);
  const row = consultar(
    db,
    `SELECT * FROM proventos_programados WHERE chave = ? AND COALESCE(situacao, 'anunciado') <> 'lancado'`,
    [chave],
  )[0];
  if (!row) throw new Error("Esse anúncio já foi lançado ou não existe mais.");
  const ticker = String(row.ticker);
  const tipo = String(row.tipo);
  const dataCom = String(row.data_com);
  const qtd = quantidadeNaData(db, ticker, dataCom);
  const bruto = Math.round(qtd * num(row.valor_cota) * 100) / 100;
  if (bruto <= 0) throw new Error("Na data-com a quantidade era zero. Não há o que lançar.");
  const cat = String(
    consultar(
      db,
      `SELECT categoria FROM transacoes WHERE UPPER(TRIM(ticker)) = ? AND categoria IS NOT NULL ORDER BY data DESC, id DESC LIMIT 1`,
      [ticker],
    )[0]?.categoria ?? "",
  );
  if (tipo === "Amortização") {
    const ultimo = consultar(
      db,
      `SELECT qtd_acumulada AS qtd, custo_acum_brl AS custo, categoria, instituicao
       FROM transacoes WHERE UPPER(TRIM(ticker)) = ? ORDER BY data DESC, id DESC LIMIT 1`,
      [ticker],
    )[0];
    if (!ultimo) throw new Error("Não há posição desse ativo para reduzir o custo.");
    const qtdAtual = num(ultimo.qtd);
    const custo = Math.max(0, num(ultimo.custo) - bruto);
    executar(
      db,
      `INSERT INTO transacoes (
          data, tipo_operacao, categoria, ticker, quantidade, valor_brl, moeda, origem, nota,
          qtd_anterior, custo_ant_brl, qtd_acumulada, custo_acum_brl, preco_medio_brl, conta_id
        ) VALUES (?, 'Amortização', ?, ?, 0, ?, 'BRL', 'Nacional', ?, ?, ?, ?, ?, ?, ?)`,
      [
        dataPagamento,
        cat || String(ultimo.categoria ?? ""),
        ticker,
        bruto,
        `Amortização ${ticker}. Não é rendimento. Reduz o custo.`,
        qtdAtual,
        num(ultimo.custo),
        qtdAtual,
        custo,
        qtdAtual > 0 ? custo / qtdAtual : null,
        contaId,
      ],
    );
    reconstruirPosicoes(db);
    await salvarDb();
  } else {
    const ir = irRetido(db, tipo, ticker, bruto, dataPagamento);
    await lancarExtratoBancario(
      { contaId },
      [
        {
          data: dataPagamento,
          valorBruto: bruto,
          tipoRendimento: tipoLancamento(tipo, cat),
          ticker,
          irRetido: ir,
          descricao: `${tipo} ${ticker}. Quantidade na data-com ${dataCom}: ${qtd}.`,
        },
      ],
    );
  }
  const db2 = await getDb();
  executar(
    db2,
    `UPDATE proventos_programados SET situacao = 'lancado', data_pagamento = ? WHERE chave = ?`,
    [dataPagamento, chave],
  );
  await salvarDb({ copia: false });
}
