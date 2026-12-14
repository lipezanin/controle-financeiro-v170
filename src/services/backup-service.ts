/**
 * Backup do SQLite.
 * Cópia manual: Documentos\Controle Financeiro\Backups e, com login, a tabela backups_app.
 * Cópia automática: antes de cada lançamento, o arquivo que o motor ainda lê é guardado.
 * O motor só é substituído depois dessa cópia. Cotações e sync não entram nessa fila.
 */

import { consultar, executar, esvaziarArquivoLocal, exportarArquivo, getDb, salvarDb, substituirArquivo, type LinhaSql } from "@/lib/financeiro/db";
import { SUPABASE_ANON_KEY, SUPABASE_REST } from "@/lib/supabase/config";
import { sessaoValida } from "@/lib/supabase/sessao";
import { restaurarSessao } from "@/lib/supabase/auth-cliente";
import { TABELAS_ESPELHO } from "@/lib/supabase/tabelas";
import { baixarTexto } from "@/utils/baixar";
import { apagarEspelhoDoUsuario, pausarSync } from "@/services/sync-service";
import { registrarResetManual } from "@/services/zerar-base-service";

const TABELAS_BACKUP = [...TABELAS_ESPELHO, "caixa_conferencias", "sync_conflitos"] as const;
const IDB_BACKUP = "controle-financeiro-backups";
const STORE_BACKUP = "copias";
const NOME_OK = /^controle-financeiro-(auto-)?\d{4}-\d{2}-\d{2}-\d{6}(\d{3})?\.sqlite$/;
const MAX_COPIAS_AUTO = 40;

export type BackupJson = {
  app: "controle-financeiro";
  versao: 1;
  geradoEm: string;
  tabelas: Record<string, LinhaSql[]>;
};

export type BackupItem = {
  nome: string;
  geradoEm: string;
  bytes: number;
  origem: "windows" | "aparelho" | "nuvem";
  automatico: boolean;
  caminho?: string;
};

type DesktopBackup = {
  gravarBackup?: (nome: string, bytes: Uint8Array) => Promise<{ caminho: string; bytes: number }>;
  listarBackups?: () => Promise<{ nome: string; bytes: number; caminho: string; mtime: string }[]>;
  lerBackup?: (nome: string) => Promise<Uint8Array>;
  apagarBackupAuto?: (nome: string) => Promise<unknown>;
};

function desktop(): DesktopBackup | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { cfDesktop?: DesktopBackup }).cfDesktop;
  return d?.gravarBackup ? d : null;
}

function colunas(db: Awaited<ReturnType<typeof getDb>>, tabela: string): string[] {
  return consultar(db, `PRAGMA table_info(${tabela})`).map((r) => String(r.name));
}

export function nomeDoBackup(quando = new Date(), automatico = false): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  const meio = automatico ? "auto-" : "";
  return `controle-financeiro-${meio}${quando.getFullYear()}-${p(quando.getMonth() + 1)}-${p(quando.getDate())}-${p(quando.getHours())}${p(quando.getMinutes())}${p(quando.getSeconds())}${p(quando.getMilliseconds(), 3)}.sqlite`;
}

export function dataDoNome(nome: string): string {
  const m = nome.match(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(\d{3})?/);
  if (!m) return nome;
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]}`;
}

function chaveTempo(nome: string): string {
  const m = nome.match(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(\d{3})?/);
  if (!m) return nome;
  return `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${m[6]}${m[7] ?? "000"}`;
}

function ehAutomatico(nome: string): boolean {
  return nome.includes("-auto-");
}

function abrirCofre(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_BACKUP, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_BACKUP)) req.result.createObjectStore(STORE_BACKUP);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function gravarNoCofre(nome: string, bytes: Uint8Array): Promise<void> {
  const idb = await abrirCofre();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE_BACKUP, "readwrite");
    tx.objectStore(STORE_BACKUP).put(bytes, nome);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function lerDoCofre(nome: string): Promise<Uint8Array | null> {
  const idb = await abrirCofre();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE_BACKUP, "readonly");
    const req = tx.objectStore(STORE_BACKUP).get(nome);
    req.onsuccess = () => {
      const val = req.result;
      if (val instanceof Uint8Array) resolve(val);
      else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
      else resolve(null);
    };
    req.onerror = () => reject(req.error);
  });
}

async function apagarDoCofre(nome: string): Promise<void> {
  const idb = await abrirCofre();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE_BACKUP, "readwrite");
    tx.objectStore(STORE_BACKUP).delete(nome);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function chavesDoCofre(): Promise<string[]> {
  const idb = await abrirCofre();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE_BACKUP, "readonly");
    const req = tx.objectStore(STORE_BACKUP).getAllKeys();
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String));
    req.onerror = () => reject(req.error);
  });
}

async function listarCofre(): Promise<BackupItem[]> {
  const itens: BackupItem[] = [];
  for (const nome of await chavesDoCofre()) {
    if (!NOME_OK.test(nome)) continue;
    const bytes = await lerDoCofre(nome);
    itens.push({
      nome,
      geradoEm: dataDoNome(nome),
      bytes: bytes?.byteLength ?? 0,
      origem: "aparelho",
      automatico: ehAutomatico(nome),
    });
  }
  return itens;
}

/** Cópia do arquivo ainda não modificado. Não grava no motor e não vai para a nuvem. */
export async function guardarCopiaAntes(bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength < 16) return;
  if (new TextDecoder().decode(bytes.slice(0, 15)) !== "SQLite format 3") return;
  const nome = nomeDoBackup(new Date(), true);
  await gravarNoCofre(nome, bytes);
  const desk = desktop();
  if (desk?.gravarBackup) {
    try {
      await desk.gravarBackup(nome, bytes);
    } catch {
      /* a cópia neste aparelho já existe */
    }
  }
  await podarAutomaticos();
}

async function podarAutomaticos(): Promise<void> {
  const locais = (await listarCofre())
    .filter((i) => i.automatico)
    .sort((a, b) => (chaveTempo(a.nome) < chaveTempo(b.nome) ? 1 : -1));
  const desk = desktop();
  for (const item of locais.slice(MAX_COPIAS_AUTO)) {
    await apagarDoCofre(item.nome);
    if (desk?.apagarBackupAuto) {
      try {
        await desk.apagarBackupAuto(item.nome);
      } catch {
        /* já removido */
      }
    }
  }
}

function bytesParaBase64(bytes: Uint8Array): string {
  let bin = "";
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(i + passo, bytes.length)));
  }
  return btoa(bin);
}

function base64ParaBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function blobDe(bytes: Uint8Array): Blob {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  return new Blob([copia]);
}

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") return bytes;
  const stream = blobDe(bytes).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") return bytes;
  const stream = blobDe(bytes).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function sessao() {
  return sessaoValida() ?? (await restaurarSessao());
}

async function nuvem(path: string, init: RequestInit): Promise<{ ok: boolean; status: number; texto: string }> {
  const s = await sessao();
  if (!s) return { ok: false, status: 401, texto: "Sem login no espelho." };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const r = await fetch(`${SUPABASE_REST}/${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${s.accessToken}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(init.headers ?? {}),
      },
    });
    const texto = await r.text();
    return { ok: r.ok, status: r.status, texto };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "rede";
    return { ok: false, status: 0, texto: msg.includes("abort") ? "timeout" : msg };
  } finally {
    clearTimeout(timer);
  }
}

async function enviarNuvem(nome: string, bytes: Uint8Array): Promise<string> {
  const s = await sessao();
  if (!s) return "Nuvem não recebeu: entre no espelho para gravar a cópia lá.";
  const zip = await gzip(bytes);
  const res = await nuvem("backups_app", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: s.userId,
      nome,
      gerado_em: new Date().toISOString(),
      bytes: bytes.byteLength,
      conteudo: `gzip:${bytesParaBase64(zip)}`,
    }),
  });
  if (res.ok) return "Cópia gravada na nuvem.";
  if (res.texto.includes("PGRST205") || res.texto.includes("backups_app")) {
    return "Windows gravou. A nuvem ainda não tem a tabela backups_app: cole supabase/backups-app.sql no SQL Editor.";
  }
  return `Windows gravou. Nuvem recusou: ${res.texto.slice(0, 180)}`;
}

export async function montarBackup(): Promise<BackupJson> {
  const db = await getDb();
  const tabelas: Record<string, LinhaSql[]> = {};
  for (const t of TABELAS_BACKUP) {
    try {
      tabelas[t] = consultar(db, `SELECT * FROM ${t}`);
    } catch {
      tabelas[t] = [];
    }
  }
  return { app: "controle-financeiro", versao: 1, geradoEm: new Date().toISOString(), tabelas };
}

export async function baixarBackup(): Promise<number> {
  const b = await montarBackup();
  const n = Object.values(b.tabelas).reduce((a, l) => a + l.length, 0);
  const dia = b.geradoEm.slice(0, 10);
  baixarTexto(`controle-financeiro-${dia}.json`, JSON.stringify(b), "application/json");
  return n;
}

export type ResultadoBackup = {
  nome: string;
  bytes: number;
  caminho: string | null;
  detalhe: string;
};

/** Lê o banco vivo e grava a cópia fora dele. O motor não é reescrito. */
export async function criarBackupCompleto(): Promise<ResultadoBackup> {
  const bytes = await exportarArquivo();
  const nome = nomeDoBackup();
  await gravarNoCofre(nome, bytes);
  let caminho: string | null = null;
  const desk = desktop();
  if (desk?.gravarBackup) {
    const gravado = await desk.gravarBackup(nome, bytes);
    caminho = gravado.caminho;
  }
  const nuvemMsg = await enviarNuvem(nome, bytes);
  const onde = caminho
    ? `Arquivo em ${caminho}. O banco do motor não foi alterado.`
    : "Cópia guardada neste aparelho, fora do banco do motor.";
  return { nome, bytes: bytes.byteLength, caminho, detalhe: `${onde} ${nuvemMsg}` };
}

export async function listarBackups(): Promise<BackupItem[]> {
  const mapa = new Map<string, BackupItem>();
  const desk = desktop();
  if (desk?.listarBackups) {
    for (const item of await desk.listarBackups()) {
      if (!NOME_OK.test(item.nome)) continue;
      mapa.set(item.nome, {
        nome: item.nome,
        geradoEm: dataDoNome(item.nome),
        bytes: item.bytes,
        origem: "windows",
        automatico: ehAutomatico(item.nome),
        caminho: item.caminho,
      });
    }
  }
  for (const item of await listarCofre()) {
    if (!mapa.has(item.nome)) mapa.set(item.nome, item);
  }
  const s = await sessao();
  if (s) {
    const res = await nuvem("backups_app?select=nome,bytes,gerado_em&order=gerado_em.desc", { method: "GET" });
    if (res.ok) {
      try {
        const rows = JSON.parse(res.texto) as { nome?: string; bytes?: number }[];
        for (const row of rows) {
          const nome = String(row.nome ?? "");
          if (!NOME_OK.test(nome) || mapa.has(nome)) continue;
          mapa.set(nome, {
            nome,
            geradoEm: dataDoNome(nome),
            bytes: Number(row.bytes) || 0,
            origem: "nuvem",
            automatico: ehAutomatico(nome),
          });
        }
      } catch {
        /* lista local continua valendo */
      }
    }
  }
  return [...mapa.values()].sort((a, b) => (chaveTempo(a.nome) < chaveTempo(b.nome) ? 1 : -1));
}

async function lerBytes(item: BackupItem): Promise<Uint8Array> {
  const desk = desktop();
  if (item.origem === "windows" && desk?.lerBackup) return desk.lerBackup(item.nome);
  const local = await lerDoCofre(item.nome);
  if (local) return local;
  if (desk?.lerBackup) {
    try {
      return await desk.lerBackup(item.nome);
    } catch {
      /* tenta a nuvem */
    }
  }
  const res = await nuvem(`backups_app?nome=eq.${encodeURIComponent(item.nome)}&select=conteudo`, { method: "GET" });
  if (!res.ok) throw new Error(res.texto.slice(0, 180) || "Não foi possível ler o backup.");
  const rows = JSON.parse(res.texto) as { conteudo?: string }[];
  const conteudo = rows[0]?.conteudo;
  if (!conteudo) throw new Error("Esse backup não está neste computador nem na nuvem.");
  const gzipado = conteudo.startsWith("gzip:");
  const b64 = conteudo.startsWith("gzip:") ? conteudo.slice(5) : conteudo.startsWith("raw:") ? conteudo.slice(4) : conteudo;
  const cru = base64ParaBytes(b64);
  return gzipado ? gunzip(cru) : cru;
}

async function marcarTudoPendente(): Promise<void> {
  const db = await getDb();
  for (const t of TABELAS_ESPELHO) {
    try {
      executar(db, `UPDATE ${t} SET sync_status = 'pending'`);
    } catch {
      /* tabela sem a coluna */
    }
  }
  await salvarDb({ copia: false });
}

/** A última data da lista é a padrão. Substitui o motor e esvazia a nuvem para o sync não desfazer. */
export async function restaurarBackupCompleto(item: BackupItem): Promise<void> {
  const bytes = await lerBytes(item);
  pausarSync();
  await substituirArquivo(bytes);
  await marcarTudoPendente();
  const limpou = await apagarEspelhoDoUsuario();
  registrarResetManual(!limpou);
  sessionStorage.setItem("cf-manutencao-msg", `Banco restaurado de ${item.geradoEm}.`);
  window.location.assign("/manutencao?acao=restaurar");
}

export async function resetarBancoCompleto(): Promise<void> {
  const anterior = await exportarArquivo();
  await guardarCopiaAntes(anterior);
  pausarSync();
  const limpou = await apagarEspelhoDoUsuario();
  await esvaziarArquivoLocal();
  registrarResetManual(!limpou);
  sessionStorage.setItem(
    "cf-manutencao-msg",
    limpou
      ? "Banco apagado neste computador e na nuvem. A cópia de antes do reset continua em Restaurar backup."
      : "Banco apagado neste computador. A nuvem será esvaziada no próximo sync. A cópia de antes do reset continua em Restaurar backup.",
  );
  window.location.assign("/manutencao?acao=resetar");
}

export async function restaurarBackup(texto: string): Promise<{ tabelas: number; linhas: number }> {
  let parsed: BackupJson;
  try {
    parsed = JSON.parse(texto) as BackupJson;
  } catch {
    throw new Error("Arquivo JSON inválido.");
  }
  if (parsed.app !== "controle-financeiro" || !parsed.tabelas) {
    throw new Error("Este arquivo não é um backup do Controle Financeiro.");
  }
  const db = await getDb();
  db.run("BEGIN");
  try {
    let tabelas = 0;
    let linhas = 0;
    for (const t of TABELAS_BACKUP) {
      const rows = parsed.tabelas[t];
      if (!rows) continue;
      const colsDb = new Set(colunas(db, t));
      if (!colsDb.size) continue;
      executar(db, `DELETE FROM ${t}`);
      tabelas += 1;
      for (const row of rows) {
        const cols = Object.keys(row).filter((c) => colsDb.has(c));
        if (!cols.length) continue;
        const ph = cols.map(() => "?").join(",");
        const vals = cols.map((c) => (row[c] as string | number | null) ?? null);
        executar(db, `INSERT INTO ${t} (${cols.join(",")}) VALUES (${ph})`, vals);
        linhas += 1;
      }
      if (colsDb.has("sync_status")) {
        executar(db, `UPDATE ${t} SET sync_status = 'pending' WHERE sync_status IS NULL OR sync_status = 'synced'`);
      }
    }
    db.run("COMMIT");
    await salvarDb({ copia: false });
    return { tabelas, linhas };
  } catch (e) {
    try {
      db.run("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  }
}
