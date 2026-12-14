import { createFileRoute } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BackupLocal } from "@/components/backup-local";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { importarCotahist } from "@/services/cotacao-ativos-service";
import { checarUpdate, instalarVersao, onStatusUpdate, type StatusUpdate } from "@/services/update-service";
import { importarPlanilha, importarSeed } from "@/utils/import-excel";
import { baixarHistoricoEspecie, baixarHistoricoImoveis } from "@/services/relatorio-arquivo";
import {
  criarBackupCompleto,
  listarBackups,
  resetarBancoCompleto,
  restaurarBackupCompleto,
  type BackupItem,
} from "@/services/backup-service";

type Acao = "resetar" | "backup" | "restaurar";

export const Route = createFileRoute("/manutencao")({
  validateSearch: (s: Record<string, unknown>): { acao?: Acao } => ({
    acao: s.acao === "resetar" || s.acao === "backup" || s.acao === "restaurar" ? s.acao : undefined,
  }),
  component: Pagina,
});

function avisoGuardado(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  const t = sessionStorage.getItem("cf-manutencao-msg");
  if (t) sessionStorage.removeItem("cf-manutencao-msg");
  return t;
}

function Pagina() {
  const { acao } = Route.useSearch();
  if (acao === "resetar") return <TelaReset />;
  if (acao === "backup") return <TelaBackup />;
  if (acao === "restaurar") return <TelaRestaurar />;
  return <TelaArquivos />;
}

function TelaReset() {
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState(avisoGuardado() ?? "Apaga todos os lançamentos deste computador e o espelho na nuvem.");
  const [busy, setBusy] = useState(false);

  async function resetar() {
    if (texto.trim().toUpperCase() !== "RESETAR") {
      setMsg("Digite RESETAR para confirmar.");
      return;
    }
    setBusy(true);
    setMsg("Apagando o banco local e a nuvem…");
    try {
      await resetarBancoCompleto();
    } catch (e) {
      setBusy(false);
      setMsg(e instanceof Error ? e.message : "Falha ao resetar");
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Manutenção"
        title="Resetar banco de dados"
        description="Uma ação só. Some transações, imóveis, caixa, contas, metas e o espelho. Os backups já gravados na pasta de backups continuam."
      />
      <p className="mb-4 text-sm text-muted">{msg}</p>
      <label className="mb-3 block text-xs text-muted">
        Digite RESETAR
        <input
          className="mt-1 h-10 w-full max-w-xs rounded-md border border-input-border bg-input px-2 text-sm text-fg"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          autoComplete="off"
        />
      </label>
      <Button type="button" disabled={busy} onClick={() => void resetar()}>
        Apagar todos os dados
      </Button>
    </div>
  );
}

function TelaBackup() {
  const [msg, setMsg] = useState(avisoGuardado() ?? "A cópia é gravada fora do banco que o motor usa.");
  const [busy, setBusy] = useState(false);

  async function criar() {
    setBusy(true);
    setMsg("Lendo o banco e gravando a cópia…");
    try {
      const r = await criarBackupCompleto();
      setMsg(r.detalhe);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Falha ao criar o backup");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Manutenção"
        title="Criar backup"
        description="Grava o SQLite inteiro em Documentos\\Controle Financeiro\\Backups e envia a mesma cópia para a nuvem. Cada lançamento já guarda sozinho o arquivo de antes da alteração. Esta cópia manual não mexe no banco do motor."
      />
      <p className="mb-4 text-sm text-muted">{msg}</p>
      <Button type="button" disabled={busy} onClick={() => void criar()}>
        Criar backup agora
      </Button>
    </div>
  );
}

function TelaRestaurar() {
  const [msg, setMsg] = useState(avisoGuardado() ?? "A data mais recente já vem selecionada.");
  const [lista, setLista] = useState<BackupItem[]>([]);
  const [nome, setNome] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listarBackups()
      .then((itens) => {
        setLista(itens);
        setNome(itens[0]?.nome ?? "");
      })
      .catch((e: unknown) => setMsg(e instanceof Error ? e.message : "Falha ao listar backups"));
  }, []);

  async function restaurar() {
    const item = lista.find((i) => i.nome === nome);
    if (!item) {
      setMsg("Não há backup para restaurar.");
      return;
    }
    if (!window.confirm(`Restaurar o backup de ${item.geradoEm}? Os dados atuais deste computador serão substituídos.`)) return;
    setBusy(true);
    setMsg("Restaurando…");
    try {
      await restaurarBackupCompleto(item);
    } catch (e) {
      setBusy(false);
      setMsg(e instanceof Error ? e.message : "Falha ao restaurar");
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Manutenção"
        title="Restaurar backup"
        description="A cópia mais recente fica marcada. As automáticas são o banco imediatamente antes de um lançamento, edição ou exclusão. Restaurar essa data desfaz a alteração e esvazia a nuvem para o sync não trazer o que foi apagado."
      />
      <p className="mb-4 text-sm text-muted">{msg}</p>
      {!lista.length ? <p className="mb-4 text-sm text-muted">Nenhum backup encontrado.</p> : null}
      <div className="mb-4 flex flex-col gap-2">
        {lista.map((item) => (
          <label key={item.nome} className="flex items-center gap-2 rounded-[12px] border border-border bg-surface px-3 py-2 text-sm">
            <input type="radio" name="backup" checked={nome === item.nome} onChange={() => setNome(item.nome)} />
            <span className="font-mono">{item.geradoEm}</span>
            <span className="text-xs text-muted">
              {item.automatico ? "antes da alteração" : item.origem === "windows" ? "cópia manual" : item.origem === "nuvem" ? "nuvem" : "cópia manual"}
              {item.bytes ? ` · ${(item.bytes / 1024).toFixed(0)} KB` : ""}
            </span>
          </label>
        ))}
      </div>
      <Button type="button" disabled={busy || !nome} onClick={() => void restaurar()}>
        Restaurar esta data
      </Button>
    </div>
  );
}

function TelaArquivos() {
  const fileRef = useRef<HTMLInputElement>(null);
  const cotahistRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("Ferramentas de arquivo e instalação. Não alteram a tela do dia a dia.");
  const [instalador, setInstalador] = useState({
    href: "/downloads/ControleFinanceiro-Setup.exe",
    rotulo: "Baixar última versão",
  });

  useEffect(() => {
    const aplicar = (s: StatusUpdate) => {
      if (!s.url || !s.remota || !s.url.startsWith("https://")) return;
      setInstalador({ href: s.url, rotulo: `Baixar instalador ${s.remota}` });
    };
    void checarUpdate().then(aplicar);
    return onStatusUpdate(aplicar);
  }, []);

  async function recarregarSeed() {
    setMsg("Importando planilha 2.1…");
    try {
      await importarSeed();
      setMsg("Planilha 2.1 recarregada.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Falha na importação");
    }
  }

  async function onArquivo(f: File | undefined) {
    if (!f) return;
    setMsg(`Lendo ${f.name}…`);
    try {
      await importarPlanilha(f);
      setMsg(`${f.name} importado.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Falha ao ler o arquivo");
    }
  }

  async function onCotahist(f: File | undefined) {
    if (!f) return;
    setMsg("Lendo COTAHIST…");
    try {
      const r = await importarCotahist(f);
      setMsg(`COTAHIST: ${r.gravados} tickers`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Falha no COTAHIST");
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Sistema"
        title="Manutenção"
        description="Instalador, importação e cópia de segurança. O uso diário não passa por aqui."
      />
      <p className="mb-4 text-sm text-muted">{msg}</p>
      <div className="mb-6 rounded-[10px] border border-border bg-card p-4">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent">Históricos para relançar</p>
        <p className="mt-1 text-sm text-muted">
          Baixe antes de apagar ou refazer lançamentos. Espécie reúne o caixa físico e o que foi marcado como espécie, cofre ou caixa. Imóveis reúne aquisição, custos, impostos e vendas.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              void baixarHistoricoEspecie()
                .then((n) => setMsg(`Espécie: ${n} linha(s) baixadas.`))
                .catch((e: unknown) => setMsg(e instanceof Error ? e.message : "Falha no relatório"))
            }
          >
            Baixar histórico em espécie
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              void baixarHistoricoImoveis()
                .then((n) => setMsg(`Imóveis: ${n} linha(s) baixadas.`))
                .catch((e: unknown) => setMsg(e instanceof Error ? e.message : "Falha no relatório"))
            }
          >
            Baixar transações de imóveis
          </Button>
        </div>
      </div>
      <div className="mb-6 rounded-[10px] border border-accent/40 bg-card p-4">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent">Instalador Windows</p>
        <p className="mt-1 text-sm text-muted">
          O botão baixa o instalador dentro do aplicativo e o executa. Não abre o navegador.
        </p>
        <Button
          type="button"
          className="mt-3"
          onClick={() => {
            setMsg("Baixando o instalador. Pode levar alguns minutos. Não feche o aplicativo.");
            void instalarVersao(instalador.href.startsWith("https://") ? instalador.href : null)
              .then(() => setMsg("Instalador iniciado. O aplicativo vai fechar para concluir a atualização."))
              .catch((e: unknown) => setMsg(e instanceof Error ? e.message : "Falha ao baixar o instalador"));
          }}
        >
          {instalador.rotulo}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => void recarregarSeed()}>
          Recarregar 2.1
        </Button>
        <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload className="size-3.5" />
          Importar Excel
        </Button>
        <Button variant="secondary" size="sm" onClick={() => cotahistRef.current?.click()}>
          COTAHIST B3
        </Button>
        <BackupLocal />
        <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.xls" className="hidden" onChange={(e) => void onArquivo(e.target.files?.[0])} />
        <input ref={cotahistRef} type="file" accept=".txt,.TXT,.zip,.ZIP" className="hidden" onChange={(e) => void onCotahist(e.target.files?.[0])} />
      </div>
    </div>
  );
}
