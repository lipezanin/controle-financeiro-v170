import { consultar, executar, getDb, salvarDb, type LinhaSql } from "@/lib/financeiro/db";
import { ehImovel, ehSaidaImovel } from "@/lib/financeiro/imovel";
import {
  apurarCestas,
  CESTAS,
  type Cesta,
  type LinhaPrejuizo,
  type OpCesta,
} from "@/lib/financeiro/prejuizo";

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function campo(row: LinhaSql, nome: string): unknown {
  if (row[nome] != null) return row[nome];
  const alvo = nome.toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (k.toLowerCase() === alvo) return v;
  }
  return null;
}

export function cestaDaVenda(tipo: string, origem: string, categoria: string): Cesta | null {
  if (ehImovel(categoria) || ehSaidaImovel(tipo)) return null;
  if (categoria === "Veículos" || categoria === "Veiculo") return null;
  if (!/venda/i.test(tipo)) return null;
  if (/day/i.test(tipo)) return "daytrade";
  if (origem === "Internacional") return "exterior";
  if (categoria === "Fundos Imobiliários") return "fii";
  return "acoes";
}

function entraIrpfm(classif: string): boolean {
  const n = classif
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return n === "obrigatorio" || n === "neutro";
}

type OpAno = OpCesta & { ano: number };

function operacoes(db: Awaited<ReturnType<typeof getDb>>): OpAno[] {
  const ops: OpAno[] = [];
  for (const r of consultar(
    db,
    `SELECT data, tipo_operacao, categoria, origem, classif_irpfm, ganho_capital_brl, valor_brl
     FROM transacoes
     WHERE deleted_at IS NULL OR TRIM(CAST(deleted_at AS TEXT)) = ''`,
  )) {
    const tipo = str(campo(r, "tipo_operacao"));
    const origem = str(campo(r, "origem"));
    const categoria = str(campo(r, "categoria"));
    const cesta = cestaDaVenda(tipo, origem, categoria);
    if (!cesta) continue;
    const data = str(campo(r, "data")).slice(0, 10);
    const mes = Number(data.slice(5, 7));
    const ano = Number(data.slice(0, 4));
    if (!ano || !mes) continue;
    ops.push({
      ano,
      mes,
      cesta,
      gc: num(campo(r, "ganho_capital_brl")),
      venda: num(campo(r, "valor_brl")),
      entraIrpfm: entraIrpfm(str(campo(r, "classif_irpfm"))),
    });
  }
  return ops;
}

export async function lerInformePrejuizo(ano: number): Promise<Partial<Record<Cesta, number>>> {
  const db = await getDb();
  const mapa: Partial<Record<Cesta, number>> = {};
  for (const r of consultar(db, `SELECT cesta, valor FROM irpf_prejuizo_informe WHERE ano = ?`, [ano])) {
    const cesta = str(r.cesta) as Cesta;
    if (CESTAS.includes(cesta)) mapa[cesta] = num(r.valor);
  }
  return mapa;
}

export async function salvarInformePrejuizo(ano: number, cesta: Cesta, valor: number): Promise<void> {
  const db = await getDb();
  executar(
    db,
    `INSERT INTO irpf_prejuizo_informe (ano, cesta, valor, sync_status, updated_at)
     VALUES (?, ?, ?, 'pending', ?)
     ON CONFLICT(ano, cesta) DO UPDATE SET valor = excluded.valor, sync_status = 'pending', updated_at = excluded.updated_at`,
    [ano, cesta, Math.max(0, valor), new Date().toISOString()],
  );
  await salvarDb();
}

export async function fichaPrejuizo(ano: number, isencaoAcoes: number): Promise<LinhaPrejuizo[]> {
  const db = await getDb();
  const todas = operacoes(db);
  const informe = await lerInformePrejuizo(ano);
  const saldo = { acoes: 0, daytrade: 0, fii: 0, exterior: 0 };
  for (const cesta of CESTAS) {
    if (informe[cesta] != null) {
      saldo[cesta] = informe[cesta] ?? 0;
      continue;
    }
    const anos = [...new Set(todas.filter((o) => o.cesta === cesta && o.ano < ano).map((o) => o.ano))].sort();
    let carregado = 0;
    for (const anterior of anos) {
      const apur = apurarCestas(
        todas.filter((o) => o.ano === anterior),
        { ...saldo, [cesta]: carregado },
        isencaoAcoes,
      );
      carregado = apur.filter((l) => l.cesta === cesta).at(-1)?.saldoDepois ?? carregado;
    }
    saldo[cesta] = carregado;
  }
  return apurarCestas(
    todas.filter((o) => o.ano === ano),
    saldo,
    isencaoAcoes,
  );
}
