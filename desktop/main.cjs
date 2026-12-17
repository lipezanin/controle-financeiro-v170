/**
 * Processo principal do app desktop (Windows).
 * Sobe o servidor Nitro local e abre a janela. Dados no SQLite/IndexedDB.
 */
const { app, BrowserWindow, shell, session, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

const PORT = Number(process.env.CF_PORT || 47200);
const isDev = process.env.CF_DEV === "1";

let filho = null;
let janela = null;

app.commandLine.appendSwitch("disable-http-cache");

function caminhoServidor() {
  if (isDev) return null;
  return path.join(process.resourcesPath, "output", "server", "index.mjs");
}

function subirServidor() {
  const arquivo = caminhoServidor();
  if (!arquivo) return;
  filho = spawn(process.execPath, [arquivo], {
    cwd: path.join(process.resourcesPath, "output"),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(PORT),
      NITRO_PORT: String(PORT),
      NITRO_HOST: "127.0.0.1",
      HOST: "127.0.0.1",
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  filho.stdout?.on("data", (b) => process.stdout.write(b));
  filho.stderr?.on("data", (b) => process.stderr.write(b));
}

function esperarServidor(ms = 25000) {
  const alvo = isDev ? "http://127.0.0.1:8080/" : `http://127.0.0.1:${PORT}/`;
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tenta = () => {
      const req = http.get(alvo, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - t0 > ms) reject(new Error("O servidor local não respondeu a tempo."));
        else setTimeout(tenta, 300);
      });
    };
    tenta();
  });
}

function injetarCss(win) {
  try {
    const assets = path.join(process.resourcesPath, "output", "public", "assets");
    if (!fs.existsSync(assets)) return;
    const files = fs.readdirSync(assets).filter((f) => f.endsWith(".css"));
    for (const f of files) {
      const css = fs.readFileSync(path.join(assets, f), "utf8");
      win.webContents.insertCSS(css).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0f172a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      additionalArguments: [`--cf-versao=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  const url = isDev ? "http://127.0.0.1:8080/" : `http://127.0.0.1:${PORT}/`;
  janela.loadURL(url);
  janela.webContents.on("did-finish-load", () => injetarCss(janela));
  janela.webContents.setWindowOpenHandler(({ url: u }) => {
    shell.openExternal(u);
    return { action: "deny" };
  });
}

function hostPermitido(url) {
  try {
    const h = new URL(url).hostname;
    return (
      h === "github.com" ||
      h.endsWith(".githubusercontent.com") ||
      h.endsWith(".github.com")
    );
  } catch {
    return false;
  }
}

function baixarBinario(url, dest, tipo, saltos = 0) {
  return new Promise((resolve, reject) => {
    if (saltos > 8) {
      reject(new Error("Muitos redirecionamentos no download."));
      return;
    }
    if (!hostPermitido(url)) {
      reject(new Error("URL de atualização não permitida."));
      return;
    }
    let alvo;
    try {
      alvo = new URL(url);
    } catch {
      reject(new Error("URL de atualização inválida."));
      return;
    }
    const lib = alvo.protocol === "http:" ? http : https;
    const req = lib.request(
      {
        protocol: alvo.protocol,
        hostname: alvo.hostname,
        port: alvo.port || undefined,
        path: `${alvo.pathname}${alvo.search}`,
        method: "GET",
        headers: {
          "User-Agent": "ControleFinanceiro",
          Accept: "application/octet-stream,*/*",
        },
      },
      (res) => {
        const codigo = res.statusCode || 0;
        const loc = res.headers.location;
        if (codigo >= 300 && codigo < 400 && loc) {
          res.resume();
          baixarBinario(new URL(loc, url).href, dest, tipo, saltos + 1).then(resolve, reject);
          return;
        }
        if (codigo !== 200) {
          res.resume();
          reject(new Error(`Download HTTP ${codigo}`));
          return;
        }
        const arquivo = fs.createWriteStream(dest);
        const falhou = (e) => {
          arquivo.destroy();
          fs.rmSync(dest, { force: true });
          reject(e);
        };
        res.pipe(arquivo);
        arquivo.on("finish", () =>
          arquivo.close(() => {
            try {
              const st = fs.statSync(dest);
              const cab = Buffer.alloc(8);
              const fd = fs.openSync(dest, "r");
              fs.readSync(fd, cab, 0, 8, 0);
              fs.closeSync(fd);
              const marca = cab.toString("ascii");
              const html = marca.trim().startsWith("<") || marca.trim().startsWith("{");
              const ok =
                !html &&
                (tipo === "zip"
                  ? marca.startsWith("PK") && st.size > 100
                  : marca.startsWith("MZ") && st.size > 1_000_000);
              if (!ok) {
                fs.rmSync(dest, { force: true });
                reject(
                  new Error(
                    tipo === "zip"
                      ? "O arquivo baixado não é o pacote de atualização."
                      : "O arquivo baixado não é o instalador.",
                  ),
                );
                return;
              }
              resolve(dest);
            } catch (e) {
              reject(e);
            }
          }),
        );
        arquivo.on("error", falhou);
        res.on("error", falhou);
      },
    );
    req.on("error", reject);
    req.setTimeout(180000, () => req.destroy(new Error("Tempo esgotado no download.")));
    req.end();
  });
}

function baixarArquivo(url, dest) {
  return baixarBinario(url, dest, "exe");
}

const deltaZip = () => path.join(app.getPath("temp"), "ControleFinanceiro-delta.zip");

ipcMain.handle("cf-baixar-delta", async (_evt, url) => {
  if (typeof url !== "string" || !/^https:\/\//.test(url)) throw new Error("URL de delta ausente.");
  await baixarBinario(url, deltaZip(), "zip");
  return true;
});

function pararServidor() {
  if (filho && !filho.killed) {
    try {
      filho.kill();
    } catch {
      /* o processo do servidor já tinha saído */
    }
  }
  filho = null;
}

function aspasPs(valor) {
  return `'${String(valor).replaceAll("'", "''")}'`;
}

function extrairZip(zip, stage) {
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  return new Promise((resolve, reject) => {
    const ps = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `Expand-Archive -LiteralPath ${aspasPs(zip)} -DestinationPath ${aspasPs(stage)} -Force`,
      ],
      { windowsHide: true },
    );
    ps.on("error", reject);
    ps.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("Não foi possível abrir o pacote de atualização."))));
  });
}

function copiarAtualizacao(stage, dest) {
  fs.cpSync(stage, dest, { recursive: true, force: true });
}

function elevarCopia(stage, dest) {
  const script = path.join(app.getPath("temp"), "cf-aplicar-delta.ps1");
  fs.writeFileSync(
    script,
    `$ErrorActionPreference = 'Stop'\nCopy-Item -Path (Join-Path ${aspasPs(stage)} '*') -Destination ${aspasPs(dest)} -Recurse -Force\n`,
    "utf8",
  );
  return new Promise((resolve, reject) => {
    const elev = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${JSON.stringify(script)}`,
      ],
      { windowsHide: true },
    );
    elev.on("error", reject);
    elev.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error("O Windows não autorizou gravar na pasta do aplicativo.")),
    );
  });
}

ipcMain.handle("cf-aplicar-delta", async () => {
  const zip = deltaZip();
  if (!fs.existsSync(zip)) throw new Error("A atualização ainda não foi baixada.");
  const stage = path.join(app.getPath("temp"), "cf-delta-stage");
  const dest = path.dirname(process.execPath);
  await extrairZip(zip, stage);
  pararServidor();
  try {
    copiarAtualizacao(stage, dest);
  } catch {
    await elevarCopia(stage, dest);
  }
  subirServidor();
  await esperarServidor();
  if (janela && !janela.isDestroyed()) janela.webContents.reloadIgnoringCache();
  return true;
});

ipcMain.handle("cf-atualizar", async (_evt, url) => {
  if (typeof url !== "string") throw new Error("URL ausente.");
  const dest = path.join(app.getPath("temp"), "ControleFinanceiro-Setup.exe");
  await baixarArquivo(url, dest);
  const instalador = spawn(dest, ["/S"], { detached: true, stdio: "ignore", windowsHide: true });
  instalador.unref();
  setTimeout(() => app.quit(), 500);
  return true;
});

function pastaBackups() {
  return path.join(app.getPath("documents"), "Controle Financeiro", "Backups");
}

function nomeBackupValido(nome) {
  return typeof nome === "string" && /^controle-financeiro-(auto-)?\d{4}-\d{2}-\d{2}-\d{6}(\d{3})?\.sqlite$/.test(nome);
}

function comoBuffer(bytes) {
  if (Buffer.isBuffer(bytes)) return bytes;
  if (bytes instanceof Uint8Array) return Buffer.from(bytes);
  if (Array.isArray(bytes)) return Buffer.from(bytes);
  if (bytes && bytes.type === "Buffer" && Array.isArray(bytes.data)) return Buffer.from(bytes.data);
  throw new Error("Arquivo de backup vazio.");
}

ipcMain.handle("cf-backup-gravar", async (_evt, payload) => {
  const nome = payload?.nome;
  if (!nomeBackupValido(nome)) throw new Error("Nome de backup inválido.");
  const buf = comoBuffer(payload.bytes);
  if (buf.length < 16 || buf.subarray(0, 15).toString("utf8") !== "SQLite format 3") {
    throw new Error("O arquivo não é um banco do Controle Financeiro.");
  }
  const dir = pastaBackups();
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, nome);
  fs.writeFileSync(dest, buf);
  return { caminho: dest, bytes: buf.length };
});

ipcMain.handle("cf-backup-listar", async () => {
  const dir = pastaBackups();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((nome) => nomeBackupValido(nome))
    .map((nome) => {
      const caminho = path.join(dir, nome);
      const st = fs.statSync(caminho);
      return { nome, bytes: st.size, caminho, mtime: st.mtime.toISOString() };
    });
});

ipcMain.handle("cf-backup-ler", async (_evt, nome) => {
  if (!nomeBackupValido(nome)) throw new Error("Nome de backup inválido.");
  const dest = path.join(pastaBackups(), nome);
  if (!fs.existsSync(dest)) throw new Error("Backup não encontrado na pasta de backups.");
  return fs.readFileSync(dest);
});

ipcMain.handle("cf-backup-apagar", async (_evt, nome) => {
  if (!nomeBackupValido(nome) || !String(nome).includes("-auto-")) {
    throw new Error("Só as cópias automáticas antigas podem ser apagadas por aqui.");
  }
  const dest = path.join(pastaBackups(), nome);
  if (fs.existsSync(dest)) fs.rmSync(dest, { force: true });
  return true;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (janela) {
      if (janela.isMinimized()) janela.restore();
      janela.focus();
    }
  });
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  try {
    await session.defaultSession.clearCache();
  } catch {
    /* ignore */
  }
  if (!isDev) subirServidor();
  await esperarServidor();
  criarJanela();
});

app.on("window-all-closed", () => {
  if (filho) {
    filho.kill();
    filho = null;
  }
  app.quit();
});

app.on("before-quit", () => {
  if (filho) filho.kill();
});
