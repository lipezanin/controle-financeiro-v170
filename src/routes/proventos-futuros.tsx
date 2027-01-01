import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SectionTitle } from "@/components/section-title";
import { KpiCard } from "@/components/kpi-card";
import { Button } from "@/components/ui/button";
import { formatBRL, formatData, formatQtd } from "@/lib/financeiro/format";
import { rotuloOrdem, useOrdenacao } from "@/hooks/use-ordenacao";
import {
  atualizarProgramados,
  confirmarProgramado,
  listarProgramados,
  type ProventoProgramado,
} from "@/services/proventos-programados-service";
import { listarContas, type Conta } from "@/services/contas-service";

export const Route = createFileRoute("/proventos-futuros")({
  component: Pagina,
});

function Pagina() {
  const [linhas, setLinhas] = useState<ProventoProgramado[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [contas, setContas] = useState<Conta[]>([]);
  const [contaId, setContaId] = useState(0);
  const [datas, setDatas] = useState<Record<string, string>>({});
  const ordem = useOrdenacao<"data" | "ticker" | "tipo" | "valor">("data");

  const ler = useCallback(async () => {
    setLinhas(await listarProgramados());
  }, []);

  useEffect(() => {
    void ler().catch((e) => setErro(e instanceof Error ? e.message : "Falha ao ler"));
    void listarContas().then(setContas).catch(() => setContas([]));
  }, [ler]);

  async function confirmar(p: ProventoProgramado) {
    const data = datas[p.chave] || p.dataPagamento || "";
    setOcupado(true);
    setErro(null);
    try {
      await confirmarProgramado(p.chave, contaId, data);
      await ler();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao lançar");
    } finally {
      setOcupado(false);
    }
  }

  async function atualizar() {
    setOcupado(true);
    setErro(null);
    try {
      const r = await atualizarProgramados();
      setAvisos(r.avisos);
      await ler();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao consultar a B3");
    } finally {
      setOcupado(false);
    }
  }

  const ordenadas = ordem.ordenar(linhas, (p, k) =>
    k === "ticker"
      ? p.ticker
      : k === "tipo"
        ? p.tipo
        : k === "valor"
          ? p.previsto
          : p.dataPagamento || p.dataCom,
  );
  const proventos = linhas.filter((p) => p.tipo !== "Amortização").reduce((s, p) => s + p.previsto, 0);
  const amort = linhas.filter((p) => p.tipo === "Amortização").reduce((s, p) => s + p.previsto, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Investimentos"
        title="Recebimentos futuros"
        description="Entra o que ainda vai cair na conta. A quantidade é a do fim da data-com, lida no histórico diário do ativo, mesmo que o anúncio seja posterior. A data de pagamento só aparece quando a fonte publica."
      />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <label className="text-xs text-muted">
          Conta que recebe
          <select
            className="mt-1 block h-10 min-w-56 rounded-[8px] border border-border bg-surface px-2 text-sm text-fg"
            value={contaId || ""}
            onChange={(e) => setContaId(Number(e.target.value))}
          >
            <option value="">Selecione</option>
            {contas.filter((c) => c.status !== "arquivada").map((c) => (
              <option key={c.id} value={c.id}>
                {c.apelido} · {c.moeda}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" onClick={() => void atualizar()} disabled={ocupado}>
          {ocupado ? "Aguarde…" : "Atualizar anúncios"}
        </Button>
      </div>
      {erro ? <p className="mb-4 text-sm text-loss">{erro}</p> : null}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <KpiCard label="Proventos a receber" value={formatBRL(proventos)} tom="gain" />
        <KpiCard label="Amortização a receber" value={formatBRL(amort)} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="zebra w-full min-w-[760px] text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2">
                <button type="button" onClick={() => ordem.toggle("ticker")}>
                  Ativo{rotuloOrdem(ordem.chave === "ticker", ordem.dir)}
                </button>
              </th>
              <th className="px-3 py-2">
                <button type="button" onClick={() => ordem.toggle("tipo")}>
                  Tipo{rotuloOrdem(ordem.chave === "tipo", ordem.dir)}
                </button>
              </th>
              <th className="px-3 py-2">Anúncio</th>
              <th className="px-3 py-2">
                <button type="button" onClick={() => ordem.toggle("data")}>
                  Data-com{rotuloOrdem(ordem.chave === "data", ordem.dir)}
                </button>
              </th>
              <th className="px-3 py-2">Pagamento</th>
              <th className="px-3 py-2 text-right">Por cota</th>
              <th className="px-3 py-2 text-right">Quantidade</th>
              <th className="px-3 py-2 text-right">
                <button type="button" onClick={() => ordem.toggle("valor")}>
                  Previsto{rotuloOrdem(ordem.chave === "valor", ordem.dir)}
                </button>
              </th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {ordenadas.length ? (
              ordenadas.map((p) => (
                <tr key={`${p.ticker}-${p.tipo}-${p.dataCom}-${p.valorCota}`}>
                  <td className="px-3 py-2 font-medium">{p.ticker}</td>
                  <td className="px-3 py-2">{p.tipo}</td>
                  <td className="px-3 py-2 font-mono tabular">
                    {p.dataAprovacao ? formatData(p.dataAprovacao) : "—"}
                  </td>
                  <td className="px-3 py-2 font-mono tabular">{formatData(p.dataCom)}</td>
                  <td className="px-3 py-2 font-mono tabular">
                    {p.dataPagamento ? (
                      formatData(p.dataPagamento)
                    ) : (
                      <input
                        type="date"
                        className="h-8 rounded border border-border bg-surface px-1 text-fg"
                        value={datas[p.chave] ?? ""}
                        onChange={(e) => setDatas((d) => ({ ...d, [p.chave]: e.target.value }))}
                      />
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(p.valorCota)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatQtd(p.quantidade)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(p.previsto)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button type="button" variant="secondary" size="sm" disabled={ocupado} onClick={() => void confirmar(p)}>
                      {p.tipo === "Amortização" ? "Lançar no custo" : "Confirmar"}
                    </Button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-3 py-6 text-muted" colSpan={9}>
                  Nenhum recebimento programado. Atualize os anúncios para ler a lista pública da B3.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {avisos.length ? (
        <ul className="mt-4 space-y-1 text-xs text-muted">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
