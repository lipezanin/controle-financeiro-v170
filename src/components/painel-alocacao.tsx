import { useEffect, useMemo, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { formatBRL } from "@/lib/financeiro/format";
import { lerAlvosAlocacao, montarAlocacao, salvarAlvoAlocacao } from "@/services/alocacao-service";
import { listarCarteira } from "@/services/investimento-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export function PainelAlocacao({ modo }: { modo: "tags" | "cadastro" }) {
  const [grupos, setGrupos] = useState<{ grupo: string; valor: number }[]>([]);
  const [alvos, setAlvos] = useState<Map<string, number>>(new Map());
  const [erro, setErro] = useState<string | null>(null);

  function carregar() {
    void Promise.all([listarCarteira(), lerAlvosAlocacao()])
      .then(([carteira, mapa]) => {
        setGrupos(carteira.variacaoGrupos.map((g) => ({ grupo: g.grupo, valor: g.valor })));
        setAlvos(mapa);
        setErro(null);
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler a carteira"));
  }

  useEffect(() => {
    carregar();
  }, []);

  const painel = useMemo(() => montarAlocacao(grupos, alvos), [grupos, alvos]);
  const linhas = painel.linhas.filter((l) => modo === "cadastro" || l.valor > 0 || l.alvoPct > 0);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Investimentos"
        title={modo === "cadastro" ? "Metas da carteira" : "Balanceamento"}
        description={
          modo === "cadastro"
            ? "Os 100% são só a carteira de investimentos, sem imóveis. Informe o percentual que cada categoria deve ocupar."
            : "Valor atual, alvo, quanto a categoria representa agora e o que fazer: reduzir, ampliar ou manter."
        }
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {modo === "tags" ? (
        <div className="flex flex-wrap gap-2">
          {linhas.length === 0 ? <p className="text-sm text-muted">Nenhuma categoria com posição ou alvo.</p> : null}
          {linhas.map((l) => {
            const acao = acaoDaLinha(l.atualPct, l.alvoPct);
            return (
              <div key={l.categoria} className="min-w-[220px] rounded-[16px] border border-border bg-surface px-3 py-2">
                <p className="text-sm font-medium text-fg">{l.categoria}</p>
                <p className="mt-1 font-mono text-sm tabular text-fg">{formatBRL(l.valor)}</p>
                <p className="text-xs text-muted">
                  agora {fmt(l.atualPct)}% · alvo {fmt(l.alvoPct)}%
                </p>
                <p className={acao === "reduzir" ? "text-xs text-warn" : acao === "ampliar" ? "text-xs text-loss" : "text-xs text-gain"}>
                  {acao}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[16px] border border-border">
          <table className="min-w-[520px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                <th className="px-3 py-2">Categoria</th>
                <th className="px-3 py-2 text-right">Alvo %</th>
              </tr>
            </thead>
            <tbody>
              {painel.linhas.map((l) => (
                <tr key={l.categoria}>
                  <td className="px-3 py-2 font-medium">{l.categoria}</td>
                  <td className="px-3 py-2 text-right">
                    <input
                      defaultValue={l.alvoPct ? String(l.alvoPct).replace(".", ",") : ""}
                      key={`${l.categoria}-${l.alvoPct}`}
                      className="h-8 w-24 rounded-md border border-input-border bg-input px-2 text-right font-mono text-xs text-fg"
                      inputMode="decimal"
                      aria-label={`Alvo de ${l.categoria}`}
                      onBlur={(e) => {
                        const n = parseNumeroBR(e.target.value);
                        void salvarAlvoAlocacao(l.categoria, n).then(carregar);
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={painel.somaAlvos > 0 && Math.abs(painel.somaAlvos - 100) > 0.05 ? "px-3 py-2 text-xs text-warn" : "px-3 py-2 text-xs text-muted"}>
            Soma dos alvos: {fmt(painel.somaAlvos)}%
            {painel.somaAlvos > 0 && Math.abs(painel.somaAlvos - 100) > 0.05 ? " · precisa fechar 100%" : painel.somaAlvos > 0 ? " · fecha os 100%" : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function acaoDaLinha(atual: number, alvo: number): "reduzir" | "ampliar" | "manter" | "definir" {
  if (alvo <= 0) return "definir";
  const desvio = atual - alvo;
  if (desvio > 0.5) return "reduzir";
  if (desvio < -0.5) return "ampliar";
  return "manter";
}

function fmt(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}
