import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { usePeriodo } from "@/hooks/periodo-context";
import { rotuloOrdem, useOrdenacao } from "@/hooks/use-ordenacao";
import { formatBRL } from "@/lib/financeiro/format";
import { CESTAS, NOME_CESTA, type Cesta } from "@/lib/financeiro/prejuizo";
import { fichaPrejuizo, lerInformePrejuizo, salvarInformePrejuizo } from "@/services/prejuizo-service";
import type { LinhaPrejuizo } from "@/lib/financeiro/prejuizo";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/irpf-prejuizos")({
  component: Pagina,
});

function Pagina() {
  const { periodo } = usePeriodo();
  const ano = periodo.ano;
  const [linhas, setLinhas] = useState<LinhaPrejuizo[]>([]);
  const [informe, setInforme] = useState<Partial<Record<Cesta, string>>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const ordem = useOrdenacao<"cesta" | "mes" | "ganho" | "perda" | "comp" | "trib" | "saldo" | "sit">("mes");
  const ordenadas = ordem.ordenar(linhas, (l, k) => {
    if (k === "cesta") return NOME_CESTA[l.cesta];
    if (k === "mes") return l.mes;
    if (k === "ganho") return l.ganho;
    if (k === "perda") return l.perda;
    if (k === "comp") return l.compensado;
    if (k === "trib") return l.tributavel;
    if (k === "saldo") return l.saldoDepois;
    return l.isento ? 1 : 0;
  });

  const carregar = useCallback(() => {
    void fichaPrejuizo(ano, 20_000).then(setLinhas);
    void lerInformePrejuizo(ano).then((m) => {
      const texto: Partial<Record<Cesta, string>> = {};
      for (const c of CESTAS) if (m[c] != null) texto[c] = String(m[c]).replace(".", ",");
      setInforme(texto);
    });
  }, [ano]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="IRPF"
        title="Prejuízos por cesta"
        description="Cada cesta só compensa a si mesma. O saldo que sobra vai para o mês seguinte. Isso não é crédito de imposto e não reduz o IRPFM das outras rendas."
      />
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CESTAS.map((cesta) => {
          const ultima = [...linhas].reverse().find((l) => l.cesta === cesta);
          return (
            <form
              key={cesta}
              className="rounded-[16px] border border-border bg-surface p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void salvarInformePrejuizo(ano, cesta, parseNumeroBR(informe[cesta] ?? "0")).then(() => {
                  setMsg(`Saldo inicial de ${NOME_CESTA[cesta]} gravado.`);
                  carregar();
                });
              }}
            >
              <p className="text-sm font-medium text-fg">{NOME_CESTA[cesta]}</p>
              <p className="mt-1 text-xs text-muted">Saldo que resta em dezembro: {formatBRL(ultima?.saldoDepois)}</p>
              <label className="mt-3 block text-xs text-muted">
                Prejuízo informado da declaração anterior
                <CampoValor value={informe[cesta] ?? ""} onChange={(v) => setInforme((s) => ({ ...s, [cesta]: v }))} />
              </label>
              <Button type="submit" className="mt-3">
                Gravar saldo inicial
              </Button>
            </form>
          );
        })}
      </div>
      <div className="overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[860px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2.5"><button type="button" onClick={() => ordem.toggle("cesta")}>Cesta{rotuloOrdem(ordem.chave === "cesta", ordem.dir)}</button></th>
              <th className="px-2 py-2.5"><button type="button" onClick={() => ordem.toggle("mes")}>Mês{rotuloOrdem(ordem.chave === "mes", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("ganho")}>Ganho{rotuloOrdem(ordem.chave === "ganho", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("perda")}>Perda{rotuloOrdem(ordem.chave === "perda", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("comp")}>Compensado{rotuloOrdem(ordem.chave === "comp", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("trib")}>Tributável{rotuloOrdem(ordem.chave === "trib", ordem.dir)}</button></th>
              <th className="px-2 py-2.5 text-right"><button type="button" onClick={() => ordem.toggle("saldo")}>Saldo{rotuloOrdem(ordem.chave === "saldo", ordem.dir)}</button></th>
              <th className="px-2 py-2.5"><button type="button" onClick={() => ordem.toggle("sit")}>Situação{rotuloOrdem(ordem.chave === "sit", ordem.dir)}</button></th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((l) => (
              <tr key={`${l.cesta}-${l.mes}`}>
                <td className="px-3 py-2">{NOME_CESTA[l.cesta]}</td>
                <td className="px-2 py-2">{l.mes}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.ganho)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.perda)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.compensado)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.tributavel)}</td>
                <td className="px-2 py-2 text-right font-mono tabular">{formatBRL(l.saldoDepois)}</td>
                <td className="px-2 py-2">{l.isento ? "Ganho isento, prejuízo preservado" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-subtle">
        Se você não gravar o saldo inicial, o app calcula o que as operações anteriores a {ano} deixaram. O valor gravado substitui essa conta.
      </p>
    </div>
  );
}
