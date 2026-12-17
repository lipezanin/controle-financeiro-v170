import { apagarComTombstone, consultar, executar, getDb, salvarDb, type LinhaSql } from "@/lib/financeiro/db";
import { ISENCAO_UNICO_BEM, TIPOS_CUSTO_VEICULO } from "@/lib/financeiro/veiculo";

export type Veiculo = {
  id: number;
  nome: string;
  descricao: string;
  dataAquisicao: string;
  status: string;
  divida: number;
  custo: number;
  quantidade: number;
};

export type LancamentoVeiculo = {
  id: number;
  veiculoId: number;
  nome: string;
  data: string;
  tipo: string;
  valor: number;
  ganho: number;
  isento: boolean;
  classif: string;
  descricao: string;
};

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

function vivo(row: LinhaSql): boolean {
  return str(campo(row, "deleted_at")).trim() === "";
}

export async function listarVeiculos(): Promise<Veiculo[]> {
  const db = await getDb();
  const bens = consultar(db, `SELECT * FROM veiculos`).filter(vivo);
  const lanc = consultar(db, `SELECT * FROM veiculos_lancamentos`).filter(vivo);
  return bens
    .map((b) => {
      const id = num(campo(b, "id"));
      const movimentos = lanc.filter((l) => num(campo(l, "veiculo_id")) === id);
      const venda = movimentos.find((l) => str(campo(l, "tipo")) === "Venda");
      const custo = movimentos
        .filter((l) => (TIPOS_CUSTO_VEICULO as readonly string[]).includes(str(campo(l, "tipo"))))
        .reduce((s, l) => s + num(campo(l, "valor")), 0);
      return {
        id,
        nome: str(campo(b, "nome")),
        descricao: str(campo(b, "descricao")),
        dataAquisicao: str(campo(b, "data_aquisicao")).slice(0, 10),
        status: venda ? "Vendido" : str(campo(b, "status")) || "Ativo",
        divida: num(campo(b, "divida")),
        custo: venda ? 0 : custo,
        quantidade: venda ? 0 : 1,
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function listarLancamentosVeiculo(): Promise<LancamentoVeiculo[]> {
  const db = await getDb();
  const nomes = new Map<number, string>();
  for (const b of consultar(db, `SELECT id, nome FROM veiculos`)) nomes.set(num(b.id), str(b.nome));
  return consultar(db, `SELECT * FROM veiculos_lancamentos ORDER BY data, id`)
    .filter(vivo)
    .map((r) => ({
      id: num(campo(r, "id")),
      veiculoId: num(campo(r, "veiculo_id")),
      nome: nomes.get(num(campo(r, "veiculo_id"))) ?? "",
      data: str(campo(r, "data")).slice(0, 10),
      tipo: str(campo(r, "tipo")),
      valor: num(campo(r, "valor")),
      ganho: num(campo(r, "ganho")),
      isento: num(campo(r, "isento")) === 1,
      classif: str(campo(r, "classif_irpfm")),
      descricao: str(campo(r, "descricao")),
    }));
}

export async function cadastrarVeiculo(nome: string, descricao?: string): Promise<void> {
  const limpo = nome.trim();
  if (!limpo) throw new Error("Informe o nome do veículo.");
  const db = await getDb();
  const existe = consultar(
    db,
    `SELECT id FROM veiculos WHERE lower(nome) = lower(?) AND (deleted_at IS NULL OR TRIM(deleted_at) = '')`,
    [limpo],
  )[0];
  if (existe) throw new Error("Este veículo já está cadastrado.");
  executar(
    db,
    `INSERT INTO veiculos (nome, descricao, data_aquisicao, status, divida, updated_at, sync_status)
     VALUES (?, ?, '', 'Ativo', 0, ?, 'pending')`,
    [limpo, descricao?.trim() || "", new Date().toISOString()],
  );
  await salvarDb();
}

export async function lancarVeiculo(input: {
  nome: string;
  data: string;
  tipo: "Aquisição" | "Parcela" | "Acessório" | "Venda";
  valor: number;
  descricao?: string;
  divida?: number;
  unicoBem?: boolean;
  classif?: string;
  contaId?: number;
}): Promise<void> {
  const nome = input.nome.trim();
  if (!nome) throw new Error("Informe o veículo.");
  if (!input.data || input.valor <= 0) throw new Error("Informe a data e o valor.");
  if (!input.contaId) throw new Error("Escolha a conta.");
  const db = await getDb();
  const agora = new Date().toISOString();
  const row = consultar(db, `SELECT id FROM veiculos WHERE lower(nome) = lower(?) AND (deleted_at IS NULL OR TRIM(deleted_at) = '')`, [
    nome,
  ])[0];
  if (!row) throw new Error("Cadastre o veículo em Bens antes de lançar.");
  if (input.divida != null) {
    executar(db, `UPDATE veiculos SET divida = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`, [
      input.divida,
      agora,
      num(row.id),
    ]);
  }
  const id = num(row.id);
  let ganho = 0;
  let isento = 0;
  if (input.tipo === "Venda") {
    const custo = consultar(db, `SELECT tipo, valor FROM veiculos_lancamentos WHERE veiculo_id = ?`, [id])
      .filter((l) => (TIPOS_CUSTO_VEICULO as readonly string[]).includes(str(l.tipo)))
      .reduce((s, l) => s + num(l.valor), 0);
    ganho = input.valor - custo;
    isento = input.unicoBem && input.valor <= ISENCAO_UNICO_BEM ? 1 : 0;
    executar(db, `UPDATE veiculos SET status = 'Vendido', updated_at = ?, sync_status = 'pending' WHERE id = ?`, [agora, id]);
  }
  executar(
    db,
    `INSERT INTO veiculos_lancamentos
      (veiculo_id, data, tipo, valor, ganho, isento, classif_irpfm, descricao, conta_id, updated_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [id, input.data, input.tipo, input.valor, ganho, isento, input.classif?.trim() || "", input.descricao?.trim() || "", input.contaId, agora],
  );
  await salvarDb();
}

export async function atualizarDividaVeiculo(id: number, divida: number): Promise<void> {
  const db = await getDb();
  executar(db, `UPDATE veiculos SET divida = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`, [
    Math.max(0, divida),
    new Date().toISOString(),
    id,
  ]);
  await salvarDb();
}

export type GanhoVeiculoMes = {
  mes: number;
  ganho: number;
  valor: number;
  imposto: number;
  irpfm: number;
  nome: string;
  data: string;
  isento: boolean;
};

export async function ganhosVeiculoNoAno(ano: number): Promise<GanhoVeiculoMes[]> {
  const lista = await listarLancamentosVeiculo();
  return lista
    .filter((l) => l.tipo === "Venda" && l.data.startsWith(String(ano)))
    .map((l) => ({
      mes: Number(l.data.slice(5, 7)),
      ganho: Math.max(0, l.ganho),
      valor: Math.max(0, l.valor),
      imposto: 0,
      irpfm: 0,
      nome: l.nome,
      data: l.data,
      isento: false,
    }));
}

export async function excluirLancamentosVeiculo(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  apagarComTombstone(db, "veiculos_lancamentos", ids);
  await salvarDb();
}
