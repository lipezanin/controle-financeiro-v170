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

export const Route = createFileRoute("/manutencao")({
  component: Pagina,
});

function Pagina() {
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
