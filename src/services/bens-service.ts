import { consultar, executar, getDb, salvarDb, type LinhaSql } from "@/lib/financeiro/db";
import { listarPainelImoveis } from "@/services/imovel-service";
import { lancarTransacao } from "@/services/lancamento-service";
import { cadastrarVeiculo, lancarVeiculo, listarVeiculos } from "@/services/veiculo-service";

export type TipoBem = "Imóvel" | "Móvel" | "Empresa";

export type Bem = {
  id: number;
  tipo: TipoBem;
  nome: string;
  descricao: string;
  status: string;
  custo: number;
  quantidade: number;
  valor: number;
};

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function vivo(row: LinhaSql): boolean {
  return str(row.deleted_at).trim() === "";
}

export async function listarBens(): Promise<Bem[]> {
  const db = await getDb();
  const painel = await listarPainelImoveis();
  const porNome = new Map(painel.map((p) => [p.ticker.toUpperCase(), p]));
  const linhas = consultar(db, `SELECT * FROM bens`).filter(vivo);
  const saida: Bem[] = [];
  for (const r of linhas) {
    const tipo = str(r.tipo);
    const nome = str(r.nome).trim();
    if (!nome || tipo === "Móvel") continue;
    if (tipo === "Empresa") {
      const valor = num(r.valor);
      saida.push({
        id: num(r.id),
        tipo: "Empresa",
        nome,
        descricao: str(r.descricao),
        status: str(r.status) || "Ativo",
        custo: valor,
        quantidade: 1,
        valor,
      });
      continue;
    }
    const p = porNome.get(nome.toUpperCase());
    saida.push({
      id: num(r.id),
      tipo: "Imóvel",
      nome,
      descricao: str(r.descricao),
      status: p && p.quantidade === 0 ? "Vendido" : str(r.status) || "Ativo",
      custo: p?.custo ?? 0,
      quantidade: p && p.quantidade === 0 ? 0 : 1,
      valor: p?.custo ?? 0,
    });
  }
  for (const v of await listarVeiculos()) {
    saida.push({
      id: v.id,
      tipo: "Móvel",
      nome: v.nome,
      descricao: v.descricao,
      status: v.status,
      custo: v.custo,
      quantidade: v.quantidade,
      valor: v.custo,
    });
  }
  return saida.sort((a, b) => a.tipo.localeCompare(b.tipo, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function cadastrarBem(input: {
  tipo: TipoBem;
  nome: string;
  descricao?: string;
  valor?: number;
}): Promise<void> {
  const nome = input.nome.trim();
  if (!nome) throw new Error("Informe o nome do bem.");
  if (input.tipo === "Móvel") {
    await cadastrarVeiculo(nome, input.descricao);
    return;
  }
  const tipo = input.tipo === "Empresa" ? "Empresa" : "Imóvel";
  const valor = tipo === "Empresa" ? input.valor ?? 0 : 0;
  if (tipo === "Empresa" && valor <= 0) throw new Error("Informe o valor do contrato social.");
  const db = await getDb();
  const existe = consultar(
    db,
    `SELECT id FROM bens WHERE tipo = ? AND upper(nome) = upper(?) AND (deleted_at IS NULL OR TRIM(COALESCE(deleted_at,'')) = '')`,
    [tipo, nome],
  );
  if (existe.length) throw new Error(tipo === "Empresa" ? "Esta empresa já está cadastrada." : "Este imóvel já está cadastrado.");
  executar(
    db,
    `INSERT INTO bens (tipo, nome, descricao, status, valor, updated_at, sync_status) VALUES (?, ?, ?, 'Ativo', ?, ?, 'pending')`,
    [tipo, nome, input.descricao?.trim() || "", valor, new Date().toISOString()],
  );
  await salvarDb();
}

const SEM_CONTA = new Set(["Doação recebida", "Herança", "Doação de imóvel"]);

export async function lancarCustoBem(input: {
  tipoBem: TipoBem;
  nome: string;
  bemId: number;
  data: string;
  tipo: string;
  valor: number;
  contaId?: number;
  descricao?: string;
  unicoBem?: boolean;
}): Promise<void> {
  if (input.tipoBem === "Móvel") {
    const tipo = input.tipo as "Aquisição" | "Parcela" | "Acessório" | "Venda";
    await lancarVeiculo({
      nome: input.nome,
      data: input.data,
      tipo,
      valor: input.valor,
      descricao: input.descricao,
      unicoBem: input.unicoBem,
      contaId: input.contaId,
    });
    return;
  }
  if (!SEM_CONTA.has(input.tipo) && !input.contaId) throw new Error("Escolha a conta.");
  await lancarTransacao({
    data: input.data,
    tipo: input.tipo,
    categoria: "Imóveis",
    ticker: input.nome,
    quantidade: 1,
    valorBrl: input.valor,
    nota: input.descricao,
    contaId: input.contaId,
    bemId: input.bemId,
  });
}
