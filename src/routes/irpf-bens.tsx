import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { usePeriodo } from "@/hooks/periodo-context";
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
              <th className="px-3 py-2.5">Grupo</th>
              <th className="px-2 py-2.5">Bem</th>
              <th className="px-2 py-2.5 text-right">Qtd em 31/12</th>
              <th className="px-2 py-2.5 text-right">Custo em 31/12/{ano - 1}</th>
              <th className="px-2 py-2.5 text-right">Custo em 31/12/{ano}</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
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
