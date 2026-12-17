import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { usePeriodo } from "@/hooks/periodo-context";
import { rotuloOrdem, useOrdenacao } from "@/hooks/use-ordenacao";
import { formatBRL } from "@/lib/financeiro/format";
import { gerarFoto, lerFoto, type BemFoto } from "@/services/irpf-foto-service";

export const Route = createFileRoute("/irpf-bens")({
  component: Pagina,
});

function Pagina() {
  const { periodo } = usePeriodo();
  const ano = periodo.ano;
  const [linhas, setLinhas] = useState<BemFoto[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const ordem = useOrdenacao<"grupo" | "bem" | "qtd" | "ant" | "atual">("grupo");
  const ordenadas = ordem.ordenar(linhas, (l, k) => {
    if (k === "grupo") return l.grupo;
    if (k === "bem") return l.codigo;
    if (k === "qtd") return l.quantidade;
    if (k === "ant") return l.custoAnterior;
    return l.custoAtual;
  });

  const carregar = useCallback(() => {
    void lerFoto(ano).then(setLinhas);
  }, [ano]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="IRPF"
        title="Bens e direitos em 31/12"
        description="Foto a custo, não a mercado. O ano seguinte abre em cima desta posição. Cotação continua só no dashboard."
      />
      <div className="mb-4 flex items-center gap-3">
        <Button
          type="button"
          onClick={() => {
            void gerarFoto(ano).then((lista) => {
              setLinhas(lista);
              setMsg(`Foto de ${ano} gravada com ${lista.length} bens.`);
            });
          }}
        >
          Gerar foto de 31/12
        </Button>
        {msg ? <p className="text-sm text-gain">{msg}</p> : null}
      </div>
      <div className="overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[760px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2.5"><button type="button" onClick={() => ordem.toggle("grupo")}>Grupo{rotuloOrdem(ordem.chave === "grupo", ordem.dir)}</button></th>
              <th className="px-2 py-2.5"><button type="button" onClick={() => ordem.toggle("bem")}>Bem{rotuloOrdem(ordem.chave === "bem", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("qtd")}>Qtd em 31/12{rotuloOrdem(ordem.chave === "qtd", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("ant")}>Custo em 31/12/{ano - 1}{rotuloOrdem(ordem.chave === "ant", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("atual")}>Custo em 31/12/{ano}{rotuloOrdem(ordem.chave === "atual", ordem.dir)}</button></th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((l) => (
              <tr key={`${l.grupo}-${l.codigo}`}>
                <td className="px-3 py-2">{l.grupo}</td>
                <td className="px-2 py-2">{l.codigo}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{l.quantidade.toLocaleString("pt-BR")}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.custoAnterior)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.custoAtual)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
