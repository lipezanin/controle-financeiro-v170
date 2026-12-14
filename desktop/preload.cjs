const { contextBridge, ipcRenderer } = require("electron");

const arg = process.argv.find((a) => a.startsWith("--cf-versao="));
const versao = arg ? arg.slice("--cf-versao=".length) : "";

contextBridge.exposeInMainWorld("cfDesktop", {
  ativo: true,
  versao,
  aplicarAtualizacao: (url) => ipcRenderer.invoke("cf-atualizar", url),
  baixarDelta: (url) => ipcRenderer.invoke("cf-baixar-delta", url),
  aplicarDelta: () => ipcRenderer.invoke("cf-aplicar-delta"),
  gravarBackup: (nome, bytes) => ipcRenderer.invoke("cf-backup-gravar", { nome, bytes }),
  listarBackups: () => ipcRenderer.invoke("cf-backup-listar"),
  lerBackup: (nome) => ipcRenderer.invoke("cf-backup-ler", nome),
  apagarBackupAuto: (nome) => ipcRenderer.invoke("cf-backup-apagar", nome),
});

