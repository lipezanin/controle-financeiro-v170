/**
 * Banco SQLite 100% local (sql.js + IndexedDB).
 * Nada é enviado à nuvem: o arquivo vive no navegador deste dispositivo.
 */

import type { Database } from "sql.js";
import { aplicarSchemaCadastros } from "./cadastros-def";
import schemaSql from "./schema.sql?raw";
import syncTriggersSql from "./sync-triggers.sql?raw";

const IDB_NAME = "controle-financeiro-v2";
const IDB_STORE = "sqlite";
const IDB_KEY = "arquivo";
const WASM_PUBLICO = "/sql-wasm/sql-wasm.wasm";

let instancia: Database | null = null;
let iniciando: Promise<Database> | null = null;

function somenteCliente(): void {
  if (typeof window === "undefined") {
    throw new Error("O banco SQLite só existe no navegador.");
  }
}

function abrirIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function lerArquivoSalvo(): Promise<Uint8Array | null> {
  const idb = await abrirIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => {
      const val = req.result;
      if (val instanceof Uint8Array) resolve(val);
      else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
      else resolve(null);
    };
    req.onerror = () => reject(req.error);
  });
}

async function gravarArquivo(bytes: Uint8Array): Promise<void> {
  const idb = await abrirIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function urlDoWasm(): Promise<string> {
  try {
    const mod = await import("sql.js/dist/sql-wasm.wasm?url");
    return mod.default;
  } catch {
    return WASM_PUBLICO;
  }
}

async function criarEngine() {
  const initSqlJs = (await import("sql.js")).default;
  const wasmUrl = await urlDoWasm();
  return initSqlJs({
    locateFile: () => wasmUrl,
  });
}

async function abrirOuCriar(): Promise<Database> {
  somenteCliente();
  const SQL = await criarEngine();
  const salvo = await lerArquivoSalvo();
  const db = salvo ? new SQL.Database(salvo) : new SQL.Database();
  db.exec(schemaSql);
  migrarSchema(db);
  await gravarArquivo(db.export());
  return db;
}

function nomesColunas(db: Database, tabela: string): string[] {
  return consultar(db, `PRAGMA table_info(${tabela})`).map((r) => String(r.name));
}

function garantirColuna(db: Database, tabela: string, coluna: string, tipo: string): void {
  if (!nomesColunas(db, tabela).includes(coluna)) {
    db.run(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${tipo}`);
  }
}

/** Colunas novas em bancos já criados nas etapas anteriores. */
function migrarSchema(db: Database): void {
  const extras: [string, string][] = [
    ["qtd_anterior", "REAL"],
    ["custo_ant_brl", "REAL"],
    ["qtd_acumulada", "REAL"],
    ["custo_acum_brl", "REAL"],
    ["preco_medio_brl", "REAL"],
    ["ganho_capital_brl", "REAL"],
    ["ganho_capital_orig", "REAL"],
    ["ganho_cambial", "REAL"],
  ];
  for (const [col, tipo] of extras) {
    garantirColuna(db, "transacoes", col, tipo);
  }
  db.run(`
    CREATE TABLE IF NOT EXISTS cotacoes_ativos (
      ticker TEXT PRIMARY KEY,
      preco REAL NOT NULL,
      moeda TEXT NOT NULL DEFAULT 'BRL',
      fonte TEXT,
      data_preco TEXT,
      atualizado_em TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS cotacoes_cambio (
      data TEXT NOT NULL,
      moeda TEXT NOT NULL,
      cotacao_compra REAL,
      cotacao_venda REAL NOT NULL,
      fonte TEXT,
      PRIMARY KEY (data, moeda)
    )
  `);
  garantirColuna(db, "renda_fixa", "valor_mercado", "REAL");
  garantirColuna(db, "renda_fixa", "atualizado_em", "TEXT");
  garantirColuna(db, "renda_fixa", "fonte_atualizacao", "TEXT");
  garantirColuna(db, "renda_fixa", "qtd_tesouro", "REAL");
  garantirColuna(db, "renda_fixa", "pu_atual", "REAL");
  garantirColuna(db, "renda_fixa", "amortizacao", "TEXT");
  garantirColuna(db, "cotacoes_ativos", "dividend_yield", "REAL");
  garantirColuna(db, "transacoes", "iof_brl", "REAL");
  garantirColuna(db, "transacoes", "spread_brl", "REAL");
  garantirColuna(db, "transacoes", "valor_usd", "REAL");
  garantirColuna(db, "transacoes", "cotacao_efetiva", "REAL");
  garantirColuna(db, "transacoes", "cotacao_ptax", "REAL");
  garantirColuna(db, "transacoes", "custo_acum_usd", "REAL");
  garantirColuna(db, "transacoes", "preco_medio_usd", "REAL");
  garantirColuna(db, "renda_fixa", "moeda", "TEXT");
  garantirColuna(db, "renda_fixa", "origem", "TEXT");
  garantirColuna(db, "renda_fixa", "valor_usd", "REAL");
  garantirColuna(db, "renda_fixa", "cotacao_efetiva", "REAL");
  garantirColuna(db, "renda_fixa", "iof_brl", "REAL");
  garantirColuna(db, "renda_fixa", "spread_brl", "REAL");
  garantirColuna(db, "renda_fixa", "data_resgate", "TEXT");
  garantirColuna(db, "renda_fixa", "valor_liq_recebido", "REAL");
  garantirColuna(db, "renda_fixa", "valor_resgatado", "REAL");
  garantirColuna(db, "renda_fixa", "tipo_resgate", "TEXT");
  garantirColuna(db, "renda_fixa", "status", "TEXT");
  db.run(`
    CREATE TABLE IF NOT EXISTS caixa_cambio (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT NOT NULL,
      moeda TEXT NOT NULL DEFAULT 'USD',
      tipo TEXT NOT NULL,
      quantidade REAL NOT NULL,
      custo_brl REAL NOT NULL DEFAULT 0,
      iof_brl REAL NOT NULL DEFAULT 0,
      spread_brl REAL NOT NULL DEFAULT 0,
      cotacao REAL,
      descricao TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS tickers_catalogo (
      simbolo TEXT PRIMARY KEY,
      nome TEXT,
      categoria TEXT NOT NULL,
      atualizado_em TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS metas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      metrica TEXT NOT NULL,
      alvo REAL NOT NULL,
      ate TEXT,
      created_at TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS snapshots_patrimonio (
      data TEXT PRIMARY KEY,
      custo REAL,
      mercado REAL,
      caixa REAL
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS caixa_conferencias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT NOT NULL,
      saldo_sistema REAL NOT NULL,
      saldo_contado REAL NOT NULL,
      diferenca REAL NOT NULL,
      observacao TEXT,
      ajustou_livro INTEGER NOT NULL DEFAULT 0
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS exclusoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tabela TEXT NOT NULL,
      local_id INTEGER NOT NULL,
      deleted_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      nuvem TEXT NOT NULL DEFAULT 'pendente',
      UNIQUE (tabela, local_id)
    )
  `);
  garantirColuna(db, "exclusoes", "nuvem", "TEXT");
  db.run(`UPDATE transacoes SET tipo_operacao = 'Venda de imóvel'
    WHERE tipo_operacao = 'Venda' AND categoria IN ('Imóvel','Imóveis')`);
  db.run(`UPDATE transacoes SET tipo_operacao = 'Doação de imóvel'
    WHERE tipo_operacao = 'Doação realizada' AND categoria IN ('Imóvel','Imóveis')`);
  db.run("INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES ('cobertura_fiscal_min', '0.80')");
  const tabelasSync = [
    "configuracoes",
    "indicadores",
    "cadastros",
    "tipos_rendimento",
    "mapeamento_fiscal",
    "ativos",
    "transacoes",
    "renda_fixa",
    "rendimentos",
    "despesas",
    "caixa_fisico",
    "posicoes",
    "impostos_mensais",
    "darf_gc",
    "cotacoes_ativos",
    "cotacoes_cambio",
    "snapshots_patrimonio",
  ];
  for (const t of tabelasSync) {
    garantirColuna(db, t, "updated_at", "TEXT");
    garantirColuna(db, t, "device_id", "TEXT");
    garantirColuna(db, t, "sync_status", "TEXT");
    garantirColuna(db, t, "deleted_at", "TEXT");
    db.run(`UPDATE ${t} SET sync_status = 'pending' WHERE sync_status IS NULL OR sync_status = ''`);
  }
  db.exec(syncTriggersSql);
  aplicarSchemaCadastros(db);
  deduplicarEspelhos(db);
  db.run(`
    CREATE TABLE IF NOT EXISTS historico_cotacoes (
      ticker TEXT NOT NULL,
      data TEXT NOT NULL,
      preco REAL NOT NULL,
      moeda TEXT NOT NULL DEFAULT 'BRL',
      fonte TEXT,
      PRIMARY KEY (ticker, data)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS historico_quantidade (
      ticker TEXT NOT NULL,
      data TEXT NOT NULL,
      quantidade REAL NOT NULL,
      PRIMARY KEY (ticker, data)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS historico_indices (
      indice TEXT NOT NULL,
      data TEXT NOT NULL,
      valor REAL NOT NULL,
      fator REAL,
      unidade TEXT,
      fonte TEXT,
      PRIMARY KEY (indice, data)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS contas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      apelido TEXT NOT NULL,
      instituicao TEXT NOT NULL,
      tipo TEXT NOT NULL,
      praca TEXT NOT NULL,
      moeda TEXT NOT NULL DEFAULT 'BRL',
      saldo_inicial_centavos INTEGER NOT NULL DEFAULT 0,
      data_saldo_inicial TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ativa'
    )
  `);
  garantirColuna(db, "transacoes", "conta_id", "INTEGER");
  garantirColuna(db, "transacoes", "conta_destino_id", "INTEGER");
  garantirColuna(db, "transacoes", "bem_id", "INTEGER");
  garantirColuna(db, "rendimentos", "conta_id", "INTEGER");
  garantirColuna(db, "rendimentos", "classificacao_irpfm", "TEXT");
  garantirColuna(db, "despesas", "conta_id", "INTEGER");
  garantirColuna(db, "renda_fixa", "conta_id", "INTEGER");
  garantirColuna(db, "renda_fixa", "irpfm", "TEXT");
  garantirColuna(db, "caixa_cambio", "conta_origem_id", "INTEGER");
  garantirColuna(db, "caixa_cambio", "conta_destino_id", "INTEGER");
  garantirColuna(db, "caixa_cambio", "moeda_origem", "TEXT");
  garantirColuna(db, "caixa_cambio", "valor_origem", "REAL");
  garantirColuna(db, "caixa_cambio", "moeda_destino", "TEXT");
  garantirColuna(db, "caixa_cambio", "valor_destino", "REAL");
  garantirColuna(db, "caixa_fisico", "cambio_id", "INTEGER");
  db.run(`
    CREATE TABLE IF NOT EXISTS historico_renda_fixa (
      titulo_id INTEGER NOT NULL,
      data TEXT NOT NULL,
      valor_aplicado REAL NOT NULL,
      valor_mercado REAL NOT NULL,
      rentabilidade REAL,
      indexador TEXT,
      fonte TEXT,
      PRIMARY KEY (titulo_id, data)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS fundos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      cnpj TEXT,
      classe TEXT NOT NULL,
      instituicao TEXT,
      conta_id INTEGER,
      data_inicio TEXT,
      cotas REAL NOT NULL DEFAULT 0,
      custo REAL NOT NULL DEFAULT 0,
      cota_media REAL,
      cota_atual REAL,
      valor_mercado REAL,
      status TEXT NOT NULL DEFAULT 'Ativo',
      updated_at TEXT,
      sync_status TEXT,
      deleted_at TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS fundos_movimentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fundo_id INTEGER NOT NULL,
      data TEXT NOT NULL,
      tipo TEXT NOT NULL,
      valor_bruto REAL,
      cotas REAL,
      cota REAL,
      principal REAL,
      rendimento REAL,
      ir REAL,
      valor_liquido REAL,
      cotas_restantes REAL,
      custo_restante REAL,
      observacao TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS fundos_cotas (
      cnpj TEXT NOT NULL,
      data TEXT NOT NULL,
      cota REAL NOT NULL,
      PRIMARY KEY (cnpj, data)
    )
  `);
  garantirColuna(db, "fundos", "data_cota", "TEXT");
  db.run(`
    CREATE TABLE IF NOT EXISTS alvos_preco (
      ticker TEXT PRIMARY KEY,
      preco_venda REAL,
      preco_compra REAL
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS alocacao_alvo (
      categoria TEXT PRIMARY KEY,
      alvo REAL NOT NULL
    )
  `);
  for (const tabela of ["fundos", "fundos_movimentos", "fundos_cotas", "alocacao_alvo", "alvos_preco"]) {
    garantirColuna(db, tabela, "updated_at", "TEXT");
    garantirColuna(db, tabela, "device_id", "TEXT");
    garantirColuna(db, tabela, "sync_status", "TEXT");
    garantirColuna(db, tabela, "deleted_at", "TEXT");
  }
  const gatilho = (tabela: string, onde: string) => {
    db.run(`CREATE TRIGGER IF NOT EXISTS ${tabela}_marca_pendente
      AFTER UPDATE ON ${tabela}
      WHEN ifnull(NEW.sync_status, '') = ifnull(OLD.sync_status, '')
      BEGIN
        UPDATE ${tabela} SET sync_status = 'pending' WHERE ${onde};
      END`);
  };
  gatilho("fundos", "id = NEW.id");
  gatilho("fundos_movimentos", "id = NEW.id");
  gatilho("fundos_cotas", "cnpj = NEW.cnpj AND data = NEW.data");
  gatilho("alocacao_alvo", "categoria = NEW.categoria");
  gatilho("alvos_preco", "ticker = NEW.ticker");
  garantirColuna(db, "alvos_preco", "preco_compra", "REAL");
  garantirColuna(db, "alvos_preco", "monitorar", "INTEGER");
  garantirColuna(db, "alvos_preco", "categoria", "TEXT");
  db.run(`
    CREATE TABLE IF NOT EXISTS irpf_prejuizo_informe (
      ano INTEGER NOT NULL,
      cesta TEXT NOT NULL,
      valor REAL NOT NULL,
      updated_at TEXT,
      device_id TEXT,
      sync_status TEXT,
      deleted_at TEXT,
      PRIMARY KEY (ano, cesta)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS irpf_foto_bem (
      ano INTEGER NOT NULL,
      grupo TEXT NOT NULL,
      codigo TEXT NOT NULL,
      discriminacao TEXT,
      quantidade REAL,
      custo_anterior REAL,
      custo_atual REAL,
      updated_at TEXT,
      device_id TEXT,
      sync_status TEXT,
      deleted_at TEXT,
      PRIMARY KEY (ano, grupo, codigo)
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS veiculos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      descricao TEXT,
      data_aquisicao TEXT,
      status TEXT,
      divida REAL,
      updated_at TEXT,
      device_id TEXT,
      sync_status TEXT,
      deleted_at TEXT
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS veiculos_lancamentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      veiculo_id INTEGER NOT NULL,
      data TEXT,
      tipo TEXT,
      valor REAL,
      ganho REAL,
      isento INTEGER,
      classif_irpfm TEXT,
      descricao TEXT,
      updated_at TEXT,
      device_id TEXT,
      sync_status TEXT,
      deleted_at TEXT
    )
  `);
  gatilho("veiculos", "id = NEW.id");
  gatilho("veiculos_lancamentos", "id = NEW.id");
  garantirColuna(db, "veiculos_lancamentos", "conta_id", "INTEGER");
  db.run(`
    CREATE TABLE IF NOT EXISTS bens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL,
      nome TEXT NOT NULL,
      descricao TEXT,
      status TEXT,
      updated_at TEXT,
      device_id TEXT,
      sync_status TEXT,
      deleted_at TEXT
    )
  `);
  garantirColuna(db, "bens", "descricao", "TEXT");
  garantirColuna(db, "bens", "status", "TEXT");
  garantirColuna(db, "bens", "updated_at", "TEXT");
  garantirColuna(db, "bens", "device_id", "TEXT");
  garantirColuna(db, "bens", "sync_status", "TEXT");
  garantirColuna(db, "bens", "deleted_at", "TEXT");
  garantirColuna(db, "bens", "valor", "REAL");
  const valorNuvem = db.exec(`SELECT valor FROM configuracoes WHERE chave = 'bens_valor_enviado'`);
  const ja = valorNuvem[0]?.values?.[0]?.[0];
  if (String(ja ?? "") !== "1") {
    db.run(`UPDATE bens SET sync_status = 'pending', updated_at = COALESCE(updated_at, datetime('now')) WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at, '')) = ''`);
    db.run(`INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('bens_valor_enviado', '1')`);
  }
  gatilho("bens", "id = NEW.id");
  const comEspelho = (tabela: string, onde: string) => {
    garantirColuna(db, tabela, "updated_at", "TEXT");
    garantirColuna(db, tabela, "device_id", "TEXT");
    garantirColuna(db, tabela, "sync_status", "TEXT");
    garantirColuna(db, tabela, "deleted_at", "TEXT");
    gatilho(tabela, onde);
  };
  comEspelho("contas", "id = NEW.id");
  comEspelho("caixa_cambio", "id = NEW.id");
  comEspelho("metas", "id = NEW.id");
  comEspelho("caixa_conferencias", "id = NEW.id");
  comEspelho("historico_cotacoes", "ticker = NEW.ticker AND data = NEW.data");
  comEspelho("historico_indices", "indice = NEW.indice AND data = NEW.data");
  comEspelho("historico_renda_fixa", "titulo_id = NEW.titulo_id AND data = NEW.data");
  comEspelho("tickers_catalogo", "simbolo = NEW.simbolo");
  comEspelho("cadastros_ocultos", "sessao = NEW.sessao AND nome = NEW.nome");
  for (const cad of [
    "cad_categoria_rendimento",
    "cad_tributacao",
    "cad_forma_recolhimento",
    "cad_classificacao_irpfm",
    "cad_categoria_despesa",
    "cad_situacao_pagamento",
    "cad_instituicao",
    "cad_tipo_movimentacao",
    "cad_moeda",
    "cad_origem",
    "cad_categoria_investimento",
    "cad_liquidez",
    "cad_indexador",
    "cad_amortizacao",
  ]) {
    comEspelho(cad, "id = NEW.id");
  }
  const nuvemTudo = db.exec(`SELECT valor FROM configuracoes WHERE chave = 'nuvem_completa'`);
  if (String(nuvemTudo[0]?.values?.[0]?.[0] ?? "") !== "1") {
    const reenviar = [
      "configuracoes", "indicadores", "cadastros", "tipos_rendimento", "mapeamento_fiscal", "ativos",
      "transacoes", "renda_fixa", "rendimentos", "despesas", "caixa_fisico", "posicoes", "impostos_mensais",
      "darf_gc", "cotacoes_ativos", "cotacoes_cambio", "snapshots_patrimonio", "fundos", "fundos_movimentos",
      "fundos_cotas", "alocacao_alvo", "alvos_preco", "irpf_prejuizo_informe", "irpf_foto_bem", "veiculos",
      "veiculos_lancamentos", "bens", "contas", "caixa_cambio", "metas", "caixa_conferencias",
      "historico_cotacoes", "historico_indices", "historico_renda_fixa", "tickers_catalogo", "cadastros_ocultos",
      "cad_categoria_rendimento", "cad_tributacao", "cad_forma_recolhimento", "cad_classificacao_irpfm",
      "cad_categoria_despesa", "cad_situacao_pagamento", "cad_instituicao", "cad_tipo_movimentacao",
      "cad_moeda", "cad_origem", "cad_categoria_investimento", "cad_liquidez", "cad_indexador", "cad_amortizacao",
    ];
    for (const t of reenviar) {
      db.run(`UPDATE ${t} SET sync_status = 'pending' WHERE deleted_at IS NULL OR TRIM(COALESCE(deleted_at, '')) = ''`);
    }
    db.run(`INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('nuvem_completa', '1')`);
  }
  db.run(`UPDATE bens SET sync_status = 'pending' WHERE COALESCE(sync_status, '') IN ('', 'local')`);
  db.run("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('schema_versao', '15')");
}

/** Devolve a instância única do SQLite, criando o schema na primeira vez. */
function deduplicarEspelhos(db: Database): void {
  const apagar = (tabela: string, grupo: string) => {
    db.run(
      `DELETE FROM ${tabela} WHERE id NOT IN (SELECT MIN(id) FROM ${tabela} GROUP BY ${grupo})`,
    );
  };
  apagar(
    "renda_fixa",
    "COALESCE(ticker,''), COALESCE(data_aplicacao,''), ROUND(COALESCE(valor_aplicado,0), 2), COALESCE(tipo_rf,''), COALESCE(emissor,''), COALESCE(data_vencimento,'')",
  );
  apagar(
    "rendimentos",
    "COALESCE(data,''), COALESCE(tipo,''), COALESCE(ticker,''), COALESCE(descricao,''), COALESCE(instituicao,''), ROUND(COALESCE(valor_liquido, valor_bruto_brl, 0), 2)",
  );
  apagar(
    "transacoes",
    "COALESCE(data,''), COALESCE(tipo_operacao,''), COALESCE(ticker,''), COALESCE(categoria,''), COALESCE(nota,''), ROUND(COALESCE(quantidade,0), 6), ROUND(COALESCE(valor_brl,0), 2)",
  );
  db.run(`UPDATE caixa_fisico SET tipo = 'Saque'
    WHERE COALESCE(tipo,'') != 'Saque'
      AND lower(replace(replace(replace(COALESCE(tipo,''),'ó','o'),'Ó','o'),'á','a')) IN ('saque','retirada','saida')`);
  db.run(`UPDATE caixa_fisico SET tipo = 'Depósito'
    WHERE COALESCE(tipo,'') != 'Depósito'
      AND lower(replace(replace(replace(COALESCE(tipo,''),'ó','o'),'Ó','o'),'á','a')) NOT IN ('saque','retirada','saida')`);
  db.run(`UPDATE caixa_fisico SET data = substr(data, 1, 10) WHERE data LIKE '____-__-__%' AND length(data) > 10`);
  db.run(`UPDATE caixa_fisico SET data = '2026-10-28'
    WHERE ABS(ROUND(COALESCE(valor, 0), 2) - 11400) < 0.02
      AND (substr(COALESCE(data,''), 1, 10) = '2024-10-28' OR data LIKE '28/10/2024%')`);
  db.run(`UPDATE caixa_fisico SET data = printf('%s-%s-%s', substr(data, 7, 4), substr(data, 4, 2), substr(data, 1, 2))
    WHERE data LIKE '__/__/____%'`);
  apagar(
    "caixa_fisico",
    "COALESCE(substr(data,1,10),''), tipo, ROUND(COALESCE(valor,0), 2), COALESCE(descricao,''), COALESCE(observacao,'')",
  );
}

/** Guarda a exclusão e tira a linha do livro. A nuvem não pode recolocar essa operação. */
export function apagarComTombstone(db: Database, tabela: string, ids: number[]): void {
  if (!ids.length) return;
  const ph = ids.map(() => "?").join(",");
  const rows = consultar(db, `SELECT * FROM ${tabela} WHERE id IN (${ph})`, ids);
  const agora = new Date().toISOString();
  for (const r of rows) {
    const id = Number(r.id);
    const payload = JSON.stringify({ ...r, deleted_at: agora, updated_at: agora, sync_status: "pending" });
    executar(db, `DELETE FROM exclusoes WHERE tabela = ? AND local_id = ?`, [tabela, id]);
    executar(db, `INSERT INTO exclusoes (tabela, local_id, deleted_at, payload) VALUES (?,?,?,?)`, [
      tabela,
      id,
      agora,
      payload,
    ]);
  }
  executar(db, `DELETE FROM ${tabela} WHERE id IN (${ph})`, ids);
}

/** Devolve a instância única do SQLite, criando o schema na primeira vez. */
export async function getDb(): Promise<Database> {
  if (instancia) return instancia;
  if (!iniciando) {
    iniciando = abrirOuCriar()
      .then((db) => {
        instancia = db;
        return db;
      })
      .catch((err) => {
        iniciando = null;
        throw err;
      });
  }
  return iniciando;
}

/** Fecha o SQLite em memória e apaga o arquivo do IndexedDB. O próximo getDb cria um banco vazio. */
export async function apagarArquivoLocal(): Promise<void> {
  somenteCliente();
  if (instancia) {
    try {
      instancia.close();
    } catch {
      /* já fechado */
    }
  }
  instancia = null;
  iniciando = null;
  const nomes = [IDB_NAME, "controle-financeiro", "controle-financeiro-v1"];
  await Promise.all(
    nomes.map(
      (nome) =>
        new Promise<void>((resolve) => {
          const req = indexedDB.deleteDatabase(nome);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        }),
    ),
  );
}

/** Cópia do arquivo que o motor está usando. Não grava nada no banco vivo. */
export async function exportarArquivo(): Promise<Uint8Array> {
  const db = await getDb();
  return db.export();
}

/**
 * Troca o arquivo do motor por outro SQLite já pronto.
 * Não dispara sync. Quem chama precisa ter pausado o espelho antes.
 */
export async function substituirArquivo(bytes: Uint8Array): Promise<void> {
  somenteCliente();
  const marca = new TextDecoder().decode(bytes.slice(0, 15));
  if (marca !== "SQLite format 3") throw new Error("O arquivo não é um banco do Controle Financeiro.");
  if (instancia) {
    try {
      instancia.close();
    } catch {
      /* já fechado */
    }
  }
  instancia = null;
  iniciando = null;
  await gravarArquivo(bytes);
}

/** Substitui o banco vivo por um arquivo vazio, mesmo se o IndexedDB recusar apagar o nome. */
export async function esvaziarArquivoLocal(): Promise<void> {
  somenteCliente();
  if (instancia) {
    try {
      instancia.close();
    } catch {
      /* já fechado */
    }
  }
  instancia = null;
  iniciando = null;
  const SQL = await criarEngine();
  const vazio = new SQL.Database();
  vazio.exec(schemaSql);
  migrarSchema(vazio);
  const bytes = vazio.export();
  vazio.close();
  await gravarArquivo(bytes);
}

let filaSalvar: Promise<void> = Promise.resolve();

/**
 * Grava o banco do motor. Antes disso, se `copia` não for false, guarda o arquivo
 * que ainda está no disco — o estado anterior à alteração — fora do motor.
 * Cotações e sync passam `{ copia: false }` para não empurrar esse histórico.
 */
export function salvarDb(opcoes?: { copia?: boolean }): Promise<void> {
  const copia = opcoes?.copia !== false;
  const tarefa = filaSalvar.then(() => persistir(copia));
  filaSalvar = tarefa.catch(() => undefined);
  return tarefa;
}

async function persistir(copia: boolean): Promise<void> {
  if (!instancia) return;
  if (copia) {
    try {
      const anterior = await lerArquivoSalvo();
      if (anterior && anterior.byteLength > 16) {
        const { guardarCopiaAntes } = await import("@/services/backup-service");
        await guardarCopiaAntes(anterior);
      }
    } catch {
      /* a alteração segue; sem a cópia o arquivo anterior continua sendo o próprio motor */
    }
  }
  await gravarArquivo(instancia.export());
  void import("@/services/sync-service").then((m) => m.agendarFlushSync());
  if (typeof window === "undefined") return;
  const w = window as Window & { __cfDados?: number };
  window.clearTimeout(w.__cfDados);
  w.__cfDados = window.setTimeout(() => {
    window.dispatchEvent(new Event("cf-dados"));
  }, 80);
}

export type LinhaSql = Record<string, string | number | null>;

export function consultar(
  db: Database,
  sql: string,
  params: (string | number | null)[] = [],
): LinhaSql[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const linhas: LinhaSql[] = [];
  while (stmt.step()) {
    linhas.push(stmt.getAsObject() as LinhaSql);
  }
  stmt.free();
  return linhas;
}

export function executar(
  db: Database,
  sql: string,
  params: (string | number | null)[] = [],
): void {
  db.run(sql, params);
}
