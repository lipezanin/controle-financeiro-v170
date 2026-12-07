import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { formatBRL, formatData } from "@/lib/financeiro/format";
import { listarLancamentosVeiculo, type LancamentoVeiculo } from "@/services/veiculo-service";

export const Route = createFileRoute("/veiculos-transacoes")({
  component: Pagina,
});

function Pagina() {
  const [linhas, setLinhas] = useState<LancamentoVeiculo[]>([]);

  useEffect(() => {
    void listarLancamentosVeiculo().then(setLinhas);
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Veículos"
        title="Transações"
        description="Aquisição, parcela, acessório e venda. Nada de IPVA, seguro, combustível ou revisão."
      />
      <div className="overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[720px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2.5">Data</th>
              <th className="px-2 py-2.5">Veículo</th>
              <th className="px-2 py-2.5">Tipo</th>
              <th className="px-2 py-2.5 text-right">Valor</th>
              <th className="px-2 py-2.5 text-right">Ganho</th>
              <th className="px-2 py-2.5">IR</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2">{formatData(l.data)}</td>
                <td className="px-2 py-2">{l.nome}</td>
                <td className="px-2 py-2">{l.tipo}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.valor)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{l.tipo === "Venda" ? formatBRL(l.ganho) : "—"}</td>
                <td className="px-2 py-2">{l.tipo === "Venda" ? (l.isento ? "Isento até R$ 35 mil" : l.classif || "GCAP") : "Entra no custo"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
