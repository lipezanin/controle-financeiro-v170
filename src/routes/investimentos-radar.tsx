import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { listarCarteira } from "@/services/investimento-service";
import { lerSinaisLocais, type SinalAtivo } from "@/services/sinal-mercado-service";

export const Route = createFileRoute("/investimentos-radar")({
  component: Pagina,
});

const COLUNAS = [
  { id: "Compra" as const, titulo: "Comprar" },
  { id: "Venda" as const, titulo: "Vender" },
  { id: "Neutro" as const, titulo: "Manter" },
];

function Pagina() {
  const navigate = useNavigate();
  const [sinais, setSinais] = useState<SinalAtivo[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void listarCarteira()
      .then(async (c) => {
        const itens = (c?.ativas ?? [])
          .flatMap((g) => g.posicoes.map((p) => ({ ticker: p.ticker, categoria: p.categoria })))
          .filter((p) => p.categoria !== "Fundos de Investimento" && p.categoria !== "Renda Fixa" && p.categoria !== "Imóvel" && p.categoria !== "Imóveis");
        setSinais(itens.length ? await lerSinaisLocais(itens) : []);
        setErro(null);
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao montar o radar"));
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Investimentos"
        title="Radar de ativos"
        description="Compra, venda ou manutenção pela média de 20 e de 50 pregões, mais o preço alvo gravado na análise do ativo. Agrupado pela categoria da carteira."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {!sinais.length && !erro ? <p className="text-sm text-muted">Nenhum ativo de bolsa na carteira ativa.</p> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {COLUNAS.map((col) => {
          const doGrupo = sinais.filter((s) => s.orientacao === col.id);
          const categorias = [...new Set(doGrupo.map((s) => s.categoria || "Outros"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
          return (
            <section key={col.id} className="rounded-[16px] border border-border bg-surface p-3">
              <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                {col.titulo}
                <span className="ml-2 font-mono text-fg">{doGrupo.length}</span>
              </h2>
              {!categorias.length ? <p className="text-xs text-subtle">Nenhum ativo neste grupo.</p> : null}
              {categorias.map((cat) => (
                <div key={cat} className="mb-4">
                  <p className="mb-1 text-xs font-medium text-fg">{cat}</p>
                  <ul className="space-y-1">
                    {doGrupo
                      .filter((s) => (s.categoria || "Outros") === cat)
                      .map((s) => (
                        <li key={s.ticker}>
                          <button
                            type="button"
                            className="flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-surface-2"
                            onClick={() => void navigate({ to: "/investimentos-historico", search: { ticker: s.ticker } })}
                          >
                            <span className="font-mono font-medium text-accent">{s.ticker}</span>
                            <span className="truncate text-muted">{s.tendencia}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
