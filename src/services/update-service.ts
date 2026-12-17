/**
 * Checa a última versão no GitHub (via /api/latest, que lê latest.json da Release).
 * Um clique confirma. Se existir pacote parcial, o app troca só os arquivos
 * novos e recarrega, sem o instalador. O Setup completo só entra quando não há pacote parcial.
 */

import { APP_VERSAO } from "@/lib/app-version";

export type StatusUpdate = {
  estado: "idle" | "checando" | "atualizado" | "disponivel" | "baixando" | "pronto" | "indisponivel";
  local: string;
  remota: string | null;
  notas: string | null;
  url: string | null;
  deltaUrl: string | null;
  detalhe: string;
};

type DeltaInfo = { from?: string; url?: string; bytes?: number | null };
type LatestJson = { version?: string; url?: string; notes?: string | null; delta?: DeltaInfo | null };

type Desktop = {
  ativo?: boolean;
  aplicarAtualizacao?: (url: string) => Promise<unknown>;
  baixarDelta?: (url: string) => Promise<unknown>;
  aplicarDelta?: () => Promise<unknown>;
};

function versaoDesteApp(): string {
  if (typeof window === "undefined") return APP_VERSAO;
  const desktop = (window as unknown as { cfDesktop?: { versao?: string } }).cfDesktop;
  const embutida = desktop?.versao || "";
  if (!embutida) return APP_VERSAO;
  return versaoMaior(APP_VERSAO, embutida) ? APP_VERSAO : embutida;
}

const DISMISS_KEY = "cf-update-dismiss";

let status: StatusUpdate = {
  estado: "idle",
  local: versaoDesteApp(),
  remota: null,
  notas: null,
  url: null,
  deltaUrl: null,
  detalhe: `v${APP_VERSAO}`,
};
const ouvintes = new Set<(s: StatusUpdate) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let iniciado = false;
let downloadDelta: Promise<void> | null = null;

function garantirDelta(url: string, desktop: Desktop): Promise<void> {
  if (!desktop.baixarDelta) return Promise.reject(new Error("Este aplicativo não recebe atualização parcial."));
  if (!downloadDelta) {
    const baixar = desktop.baixarDelta;
    downloadDelta = baixar(url).then(() => undefined).finally(() => {
      downloadDelta = null;
    });
  }
  return downloadDelta;
}

export function onStatusUpdate(fn: (s: StatusUpdate) => void): () => void {
  ouvintes.add(fn);
  fn(status);
  return () => {
    ouvintes.delete(fn);
  };
}

function emitir(parcial: Partial<StatusUpdate>) {
  status = { ...status, ...parcial };
  for (const fn of ouvintes) fn(status);
}

function partes(v: string): number[] {
  return v
    .replace(/^v/i, "")
    .split(/[.+-]/)
    .map((p) => Number.parseInt(p, 10) || 0);
}

/** Comparação numérica. 2.0.008 é maior que 2.0.7 e igual a 2.0.8. */
export function versaoMaior(a: string, b: string): boolean {
  const pa = partes(a);
  const pb = partes(b);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return true;
    if (da < db) return false;
  }
  return false;
}

function dispensada(versao: string): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(DISMISS_KEY) === versao;
}

export function dispensarUpdate(versao: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(DISMISS_KEY, versao);
  emitir({ estado: "atualizado", detalhe: `v${versaoDesteApp()} (aviso oculto)` });
}

export async function checarUpdate(): Promise<StatusUpdate> {
  emitir({ estado: "checando", detalhe: "Consultando versões…" });
  try {
    const r = await fetch("/api/latest", { cache: "no-store" });
    if (!r.ok) {
      emitir({ estado: "indisponivel", detalhe: `HTTP ${r.status}` });
      return status;
    }
    const ultima = (await r.json()) as LatestJson;
    const local = versaoDesteApp();
    if (!ultima.version || !ultima.url) {
      emitir({ estado: "atualizado", remota: null, detalhe: `v${local} · sem catálogo` });
      return status;
    }
    if (!versaoMaior(ultima.version, local)) {
      emitir({
        estado: "atualizado",
        local,
        remota: ultima.version,
        notas: ultima.notes ?? null,
        url: ultima.url,
        detalhe: `v${local} em dia`,
      });
      return status;
    }
    if (dispensada(ultima.version)) {
      emitir({
        estado: "atualizado",
        local,
        remota: ultima.version,
        notas: ultima.notes ?? null,
        url: ultima.url,
        detalhe: `v${local} (v${ultima.version} oculta)`,
      });
      return status;
    }
    const deltaCompativel = Boolean(ultima.delta?.url) && (!ultima.delta?.from || ultima.delta.from === local);
    emitir({
      estado: deltaCompativel ? "baixando" : "disponivel",
      local,
      remota: ultima.version,
      notas: ultima.notes ?? null,
      url: ultima.url,
      deltaUrl: deltaCompativel ? (ultima.delta?.url ?? null) : null,
      detalhe: deltaCompativel
        ? `Baixando só o que mudou para ${ultima.version}…`
        : `Nova versão ${ultima.version}`,
    });
    if (deltaCompativel && ultima.delta?.url) {
      const desktop = (window as unknown as { cfDesktop?: Desktop }).cfDesktop;
      if (desktop?.ativo && desktop.baixarDelta) {
        const versao = ultima.version;
        const deltaUrl = ultima.delta.url;
        void garantirDelta(deltaUrl, desktop)
          .then(() => {
            emitir({
              estado: "pronto",
              detalhe: `Atualização ${versao} pronta. Um clique troca só os arquivos novos, sem o instalador.`,
            });
          })
          .catch((e: unknown) => {
            emitir({
              estado: "disponivel",
              deltaUrl: null,
              detalhe: e instanceof Error ? e.message : "Delta indisponível. Use o instalador completo.",
            });
          });
      } else {
        emitir({ estado: "disponivel", detalhe: `Nova versão ${ultima.version}` });
      }
    }
    return status;
  } catch (e) {
    emitir({
      estado: "indisponivel",
      detalhe: e instanceof Error ? e.message : "Falha ao checar versão",
    });
    return status;
  }
}

const URL_INSTALADOR =
  "https://github.com/lipezanin/controle-financeiro-v170/releases/latest/download/ControleFinanceiro-Setup.exe";

function desktopAtual(): Desktop | null {
  if (typeof window === "undefined") return null;
  const desktop = (window as unknown as { cfDesktop?: Desktop }).cfDesktop;
  return desktop?.ativo ? desktop : null;
}

/** Baixa e instala sem abrir o navegador. A aba que abria e fechava não concluía o arquivo. */
export async function instalarVersao(urlInformada?: string | null): Promise<void> {
  const url = urlInformada && /^https:\/\//.test(urlInformada) ? urlInformada : status.url || URL_INSTALADOR;
  const desktop = desktopAtual();
  if (!desktop?.aplicarAtualizacao) {
    throw new Error("A ponte com o Windows não carregou. Baixe o instalador pelo link e execute o arquivo.");
  }
  emitir({ estado: "baixando", url, detalhe: "Baixando o instalador. Não feche o aplicativo." });
  await desktop.aplicarAtualizacao(url);
  emitir({ estado: "baixando", detalhe: "Instalador iniciado. O aplicativo vai fechar para concluir." });
}

/** Um clique. Se houver pacote parcial, troca os arquivos e recarrega. O instalador completo só entra se não existir pacote parcial. */
export async function confirmarAtualizacao(): Promise<void> {
  const desktop = desktopAtual();
  if (desktop?.aplicarDelta && status.deltaUrl) {
    if (status.estado !== "pronto") {
      emitir({ estado: "baixando", detalhe: "Baixando só os arquivos que mudaram…" });
      await garantirDelta(status.deltaUrl, desktop);
    }
    emitir({ estado: "baixando", detalhe: "Trocando os arquivos e recarregando…" });
    await desktop.aplicarDelta();
    emitir({ estado: "atualizado", detalhe: "Arquivos novos carregados." });
    return;
  }
  await instalarVersao(status.url);
}

export function iniciarChecagemUpdate(): void {
  if (typeof window === "undefined" || iniciado) return;
  iniciado = true;
  void checarUpdate();
  timer = setInterval(() => void checarUpdate(), 30 * 60 * 1000);
  void timer;
}
