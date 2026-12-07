import { consultar, executar, getDb, salvarDb, type LinhaSql } from "@/lib/financeiro/db";
import { ehImovel, ehSaidaImovel, TIPOS_CUSTO_IMOVEL, TIPOS_CUSTO_SEM_CAIXA } from "@/lib/financeiro/imovel";
import { TIPOS_CUSTO_VEICULO } from "@/lib/financeiro/veiculo";

export type BemFoto = {
  grupo: string;
  codigo: string;
  discriminacao: string;
  quantidade: number;
  custoAnterior: number;
  custoAtual: number;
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

type Acum = { qty: number; custo: number; grupo: string; nome: string };

function grupoBolsa(categoria: string, origem: string): string {
  if (origem === "Internacional") return "Exterior";
  if (categoria === "Fundos Imobiliários") return "FII";
  if (categoria === "Renda Fixa") return "Renda fixa";
  return categoria || "Ações";
}

function posicaoBolsa(linhas: LinhaSql[], ate: string): Map<string, Acum> {
  const mapa = new Map<string, Acum>();
  const ordenadas = [...linhas].sort((a, b) => str(campo(a, "data")).localeCompare(str(campo(b, "data"))));
  for (const r of ordenadas) {
    const data = str(campo(r, "data")).slice(0, 10);
    if (!data || data > ate) continue;
    const categoria = str(campo(r, "categoria"));
    const tipo = str(campo(r, "tipo_operacao"));
    if (ehImovel(categoria) || categoria === "Veículos") continue;
    const ticker = str(campo(r, "ticker")).trim();
    if (!ticker) continue;
    const chave = `${grupoBolsa(categoria, str(campo(r, "origem")))}|${ticker.toUpperCase()}`;
    const item = mapa.get(chave) ?? { qty: 0, custo: 0, grupo: grupoBolsa(categoria, str(campo(r, "origem"))), nome: ticker };
    const qtd = Math.abs(num(campo(r, "quantidade")));
    const valor = Math.abs(num(campo(r, "valor_brl")));
    if (tipo === "Compra" || tipo === "Aplicação") {
      item.qty += qtd || (valor > 0 ? 1 : 0);
      item.custo += valor;
    } else if (tipo === "Venda" || /resgate/i.test(tipo)) {
      const sai = Math.min(qtd || item.qty, item.qty);
      const pm = item.qty > 0 ? item.custo / item.qty : 0;
      item.qty -= sai;
      item.custo -= pm * sai;
      if (item.qty < 1e-6) {
        item.qty = 0;
        item.custo = 0;
      }
    }
    mapa.set(chave, item);
  }
  return mapa;
}

function custoImovel(linhas: LinhaSql[], ate: string): Map<string, Acum> {
  const mapa = new Map<string, Acum>();
  for (const r of linhas) {
    const data = str(campo(r, "data")).slice(0, 10);
    if (!data || data > ate) continue;
    const categoria = str(campo(r, "categoria"));
    const tipo = str(campo(r, "tipo_operacao"));
    if (!ehImovel(categoria) && !(TIPOS_CUSTO_IMOVEL as readonly string[]).includes(tipo)) continue;
    const nome = str(campo(r, "ticker")).trim();
    if (!nome) continue;
    const item = mapa.get(nome.toUpperCase()) ?? { qty: 1, custo: 0, grupo: "Imóveis", nome };
    if (ehSaidaImovel(tipo)) {
      item.qty = 0;
      item.custo = 0;
    } else {
      item.qty = 1;
      item.custo += Math.abs(num(campo(r, "valor_brl")));
      if ((TIPOS_CUSTO_SEM_CAIXA as readonly string[]).includes(tipo)) item.custo += 0;
    }
    mapa.set(nome.toUpperCase(), item);
  }
  return mapa;
}

function custoVeiculo(db: Awaited<ReturnType<typeof getDb>>, ate: string): Map<string, Acum> {
  const mapa = new Map<string, Acum>();
  const bens = consultar(db, `SELECT id, nome FROM veiculos WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at,'')) = ''`);
  const lanc = consultar(db, `SELECT * FROM veiculos_lancamentos WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at,'')) = ''`);
  for (const b of bens) {
    const id = num(b.id);
    const nome = str(b.nome);
    const movs = lanc.filter((l) => num(l.veiculo_id) === id && str(l.data).slice(0, 10) <= ate);
    const venda = movs.find((l) => str(l.tipo) === "Venda");
    if (venda) continue;
    const custo = movs
      .filter((l) => (TIPOS_CUSTO_VEICULO as readonly string[]).includes(str(l.tipo)))
      .reduce((s, l) => s + num(l.valor), 0);
    if (custo <= 0) continue;
    mapa.set(nome.toUpperCase(), { qty: 1, custo, grupo: "Veículos", nome });
  }
  return mapa;
}

function juntar(antes: Map<string, Acum>, agora: Map<string, Acum>, destino: Map<string, BemFoto>) {
  const chaves = new Set([...antes.keys(), ...agora.keys()]);
  for (const chave of chaves) {
    const a = antes.get(chave);
    const b = agora.get(chave);
    const base = b ?? a;
    if (!base) continue;
    if ((a?.custo ?? 0) <= 0.004 && (b?.custo ?? 0) <= 0.004) continue;
    destino.set(`${base.grupo}|${chave}`, {
      grupo: base.grupo,
      codigo: base.nome,
      discriminacao: `${base.grupo} · ${base.nome}`,
      quantidade: b?.qty ?? 0,
      custoAnterior: a?.custo ?? 0,
      custoAtual: b?.custo ?? 0,
    });
  }
}

export async function gerarFoto(ano: number): Promise<BemFoto[]> {
  const db = await getDb();
  const tx = consultar(db, `SELECT * FROM transacoes WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at,'')) = ''`);
  const anterior = `${ano - 1}-12-31`;
  const atual = `${ano}-12-31`;
  const bens = new Map<string, BemFoto>();
  juntar(posicaoBolsa(tx, anterior), posicaoBolsa(tx, atual), bens);
  juntar(custoImovel(tx, anterior), custoImovel(tx, atual), bens);
  juntar(custoVeiculo(db, anterior), custoVeiculo(db, atual), bens);
  const lista = [...bens.values()].sort((a, b) => a.grupo.localeCompare(b.grupo, "pt-BR") || a.codigo.localeCompare(b.codigo, "pt-BR"));
  const agora = new Date().toISOString();
  executar(db, `DELETE FROM irpf_foto_bem WHERE ano = ?`, [ano]);
  for (const b of lista) {
    executar(
      db,
      `INSERT INTO irpf_foto_bem (ano, grupo, codigo, discriminacao, quantidade, custo_anterior, custo_atual, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [ano, b.grupo, b.codigo, b.discriminacao, b.quantidade, b.custoAnterior, b.custoAtual, agora],
    );
  }
  await salvarDb();
  return lista;
}

export async function lerFoto(ano: number): Promise<BemFoto[]> {
  const db = await getDb();
  return consultar(db, `SELECT * FROM irpf_foto_bem WHERE ano = ? ORDER BY grupo, codigo`, [ano]).map((r) => ({
    grupo: str(r.grupo),
    codigo: str(r.codigo),
    discriminacao: str(r.discriminacao),
    quantidade: num(r.quantidade),
    custoAnterior: num(r.custo_anterior),
    custoAtual: num(r.custo_atual),
  }));
}
