import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { KpiCard } from "@/components/kpi-card";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/financeiro/format";
import { atualizarDividaVeiculo, listarVeiculos, type Veiculo } from "@/services/veiculo-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/veiculos")({
  component: Pagina,
});

function Pagina() {
  const [linhas, setLinhas] = useState<Veiculo[]>([]);
  const [divida, setDivida] = useState<Record<number, string>>({});

  const carregar = useCallback(() => {
    void listarVeiculos().then(setLinhas);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const ativos = linhas.filter((v) => v.status !== "Vendido");
  const custo = ativos.reduce((s, v) => s + v.custo, 0);
  const dividas = ativos.reduce((s, v) => s + v.divida, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Veículos"
        title="Bens para a declaração"
        description="Cada veículo é um bem, quantidade 1. O custo soma aquisição, parcelas e acessório que valoriza. A dívida do financiamento não reduz esse custo. IPVA, seguro, combustível e revisão não entram aqui."
      />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard label="Veículos ativos" value={String(ativos.length)} />
        <KpiCard label="Custo para o IR" value={formatBRL(custo)} />
        <KpiCard label="Saldo devedor" value={formatBRL(dividas)} hint="Dívidas e ônus. Não é custo." />
      </div>
      <div className="mb-4">
        <Link to="/veiculos-lancamento" className="text-sm text-accent">
          Lançar aquisição, parcela, acessório ou venda
        </Link>
      </div>
      <div className="flex flex-col gap-3">
        {linhas.map((v) => (
          <form
            key={v.id}
            className="grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              void atualizarDividaVeiculo(v.id, parseNumeroBR(divida[v.id] ?? String(v.divida))).then(carregar);
            }}
          >
            <div>
              <p className="text-sm font-medium text-fg">{v.nome}</p>
              <p className="text-xs text-muted">{v.status} · quantidade {v.quantidade}</p>
            </div>
            <p className="text-sm text-fg">Custo {formatBRL(v.custo)}</p>
            <label className="text-xs text-muted">
              Saldo devedor
              <CampoValor value={divida[v.id] ?? String(v.divida).replace(".", ",")} onChange={(valor) => setDivida((s) => ({ ...s, [v.id]: valor }))} />
            </label>
            <div className="flex items-end">
              <Button type="submit">Atualizar dívida</Button>
            </div>
          </form>
        ))}
      </div>
    </div>
  );
}
