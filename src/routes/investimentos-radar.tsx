import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { GraficoPrecoAtivo } from "@/components/graficos-financeiro";
import { SectionTitle } from "@/components/section-title";
import { TickerCampo } from "@/components/ticker-campo";
import { Button } from "@/components/ui/button";
import { useMercadoAtualizado } from "@/hooks/use-mercado-atualizado";
import { listarCarteira } from "@/services/investimento-service";
import {
  PRAZOS_GRAFICO,
  lerSinaisLocais,
  listarMonitorados,
  precosMonitor,
  removerMonitor,
  salvarMonitor,
  serieMonitor,
  type Monitorado,
  type PrazoGrafico,
  type SinalAtivo,
} from "@/services/sinal-mercado-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/investimentos-radar")({
  component: Pagina,
});

const COLUNAS = [
  { id: "Compra" as const, titulo: "Comprar" },
  { id: "Venda" as const, titulo: "Vender" },
  { id: "Neutro" as const, titulo: "Manter" },
];

function Pagina() {
  const [aba, setAba] = useState<"radar" | "monitor">("radar");
  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Investimentos"
        title="Radar de ativos"
        description="A carteira sugere compra, venda ou manutenção. O monitoramento é a lista que você cadastra, com preço alvo e o gráfico do período."
      />
      <div className="mb-6 flex gap-2">
        <Button type="button" variant={aba === "radar" ? "default" : "secondary"} onClick={() => setAba("radar")}>
          Carteira
        </Button>
        <Button type="button" variant={aba === "monitor" ? "default" : "secondary"} onClick={() => setAba("monitor")}>
          Monitoramento
        </Button>
      </div>
      {aba === "radar" ? <AbaCarteira /> : <AbaMonitor />}
    </div>
  );
}

function AbaCarteira() {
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
    <>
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
    </>
  );
}

function AbaMonitor() {
  const [lista, setLista] = useState<Monitorado[]>([]);
  const [precos, setPrecos] = useState<Record<string, number>>({});
  const [ticker, setTicker] = useState("");
  const [categoria, setCategoria] = useState("Ações");
  const [compra, setCompra] = useState("");
  const [venda, setVenda] = useState("");
  const [sel, setSel] = useState("");
  const [prazo, setPrazo] = useState<PrazoGrafico>("1d");
  const [serie, setSerie] = useState<{ data: string; preco: number }[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const rows = await listarMonitorados();
    setLista(rows);
    setSel((atual) => atual || rows[0]?.ticker || "");
  }, []);

  useEffect(() => {
    void carregar().catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler o monitoramento"));
  }, [carregar]);

  const atual = lista.find((m) => m.ticker === sel) ?? null;

  const lerPrecos = useCallback(async () => {
    if (!lista.length) {
      setPrecos({});
      return;
    }
    setPrecos(await precosMonitor(lista));
  }, [lista]);

  useEffect(() => {
    void lerPrecos().catch(() => setPrecos({}));
  }, [lerPrecos]);

  const lerGrafico = useCallback(async () => {
    if (!atual) {
      setSerie([]);
      return;
    }
    setSerie(await serieMonitor(atual.ticker, atual.categoria || "Ações", prazo));
  }, [atual, prazo]);

  useEffect(() => {
    void lerGrafico().catch(() => setSerie([]));
  }, [lerGrafico]);

  useMercadoAtualizado(() => {
    void lerPrecos();
    void lerGrafico();
  });

  async function incluir() {
    setErro(null);
    const chave = ticker.trim().toUpperCase();
    if (!chave) {
      setErro("Informe o ticker.");
      return;
    }
    const alvoCompra = compra.trim() ? parseNumeroBR(compra) : null;
    const alvoVenda = venda.trim() ? parseNumeroBR(venda) : null;
    await salvarMonitor({
      ticker: chave,
      categoria: categoria || "Ações",
      precoCompra: alvoCompra != null && alvoCompra > 0 ? alvoCompra : null,
      precoVenda: alvoVenda != null && alvoVenda > 0 ? alvoVenda : null,
    });
    setTicker("");
    setCompra("");
    setVenda("");
    setSel(chave);
    await carregar();
  }

  function situacao(m: Monitorado, agora: number | null): string {
    if (agora == null) return "sem cotação";
    if (m.precoCompra != null && agora <= m.precoCompra) return "atingiu a compra";
    if (m.precoVenda != null && agora >= m.precoVenda) return "atingiu o gain";
    return "dentro da faixa";
  }

  return (
    <>
      <form
        className="mb-6 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          void incluir();
        }}
      >
        <label className="text-xs text-muted">
          Ticker
          <TickerCampo value={ticker} onChange={setTicker} onCategoria={setCategoria} />
        </label>
        <label className="text-xs text-muted">
          Preço alvo de compra
          <CampoValor value={compra} onChange={setCompra} />
        </label>
        <label className="text-xs text-muted">
          Preço alvo de gain
          <CampoValor value={venda} onChange={setVenda} />
        </label>
        <div className="flex items-end lg:col-span-2">
          <Button type="submit">Incluir no monitoramento</Button>
        </div>
      </form>
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {!lista.length ? <p className="text-sm text-muted">Nenhum ativo monitorado. Cadastre um ticker, por exemplo BBAS3.</p> : null}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map((m) => {
          const doGrafico = m.ticker === sel && serie.length ? serie[serie.length - 1].preco : null;
          const agora = doGrafico ?? precos[m.ticker] ?? null;
          const estado = situacao(m, agora);
          return (
            <button
              key={m.ticker}
              type="button"
              className={`rounded-[16px] border p-3 text-left ${m.ticker === sel ? "border-accent bg-surface" : "border-border bg-surface"}`}
              onClick={() => setSel(m.ticker)}
            >
              <span className="font-mono text-sm font-medium text-accent">{m.ticker}</span>
              <span className="ml-2 text-xs text-muted">{m.categoria || "Ações"}</span>
              <p className="mt-2 font-mono text-lg text-fg">{agora == null ? "—" : agora.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              <p className="text-xs text-muted">
                Compra {m.precoCompra == null ? "—" : m.precoCompra.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                {" · "}
                Gain {m.precoVenda == null ? "—" : m.precoVenda.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <p className={`mt-1 text-xs ${estado.startsWith("atingiu") ? "text-gain" : "text-muted"}`}>{estado}</p>
            </button>
          );
        })}
      </div>
      {atual ? (
        <section className="rounded-[16px] border border-border bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-sm text-fg">{atual.ticker}</h2>
            <div className="flex gap-1">
              {PRAZOS_GRAFICO.map((p) => (
                <Button key={p.id} type="button" size="sm" variant={prazo === p.id ? "default" : "secondary"} onClick={() => setPrazo(p.id)}>
                  {p.rotulo}
                </Button>
              ))}
            </div>
          </div>
          {serie.length ? <GraficoPrecoAtivo dados={serie} nome={atual.ticker} /> : <p className="text-sm text-muted">Sem série neste período.</p>}
          <button type="button" className="mt-3 text-xs text-loss" onClick={() => void removerMonitor(atual.ticker).then(carregar)}>
            Tirar do monitoramento
          </button>
        </section>
      ) : null}
    </>
  );
}
