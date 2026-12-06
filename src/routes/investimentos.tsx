import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GraficoPrecoAtivo, GraficoYoc, CardsClasse } from "@/components/graficos-financeiro";
import { KpiCard } from "@/components/kpi-card";
import { SectionTitle } from "@/components/section-title";
import { TabelaCarteira } from "@/components/tabela-carteira";
import { Button } from "@/components/ui/button";
import { formatBRL, formatData, formatPct, formatQtd } from "@/lib/financeiro/format";
import { usePeriodo } from "@/hooks/periodo-context";
import { useRecorteMercado } from "@/hooks/mercado-context";
import { passaRecorte } from "@/lib/financeiro/mercado";
import { useMercadoAtualizado } from "@/hooks/use-mercado-atualizado";
import { rotuloOrdem, useOrdenacao } from "@/hooks/use-ordenacao";
import { dataNoPeriodo } from "@/lib/financeiro/periodo";
import {
  consultarAtivo,
  listarCarteira,
  type Carteira,
  type ResumoAtivo,
} from "@/services/investimento-service";
import { evolucaoYoc, type PontoYoc } from "@/services/rentabilidade-service";
import { serieCotacao, cicloHistoricoNoturno, type PontoHistorico } from "@/services/historico-mercado-service";
import { lerSinal, lerSinaisLocais, salvarAlvoVenda, type SinalAtivo } from "@/services/sinal-mercado-service";
import { lerAlvosAlocacao, montarAlocacao, salvarAlvoAlocacao } from "@/services/alocacao-service";
import { CampoValor } from "@/components/campo-valor";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/investimentos")({
  validateSearch: (s: Record<string, unknown>) => ({
    aba: s.aba === "inativa" ? ("inativa" as const) : s.aba === "historico" ? ("historico" as const) : ("ativa" as const),
    ticker: typeof s.ticker === "string" ? s.ticker : "",
  }),
  component: function RotaInvestimentos() {
    const s = Route.useSearch();
    return <TelaInvestimentos abaInicial={s.aba} tickerInicial={s.ticker} />;
  },
});

export function TelaInvestimentos({
  abaInicial,
  tickerInicial = "",
}: {
  abaInicial: "ativa" | "inativa" | "historico";
  tickerInicial?: string;
}) {
  const abaUrl = abaInicial;
  const tickerUrl = tickerInicial;
  const navigate = useNavigate();
  const { periodo } = usePeriodo();
  const { recorte } = useRecorteMercado();
  const [carteira, setCarteira] = useState<Carteira | null>(null);
  const [aba, setAba] = useState<"ativa" | "inativa" | "historico">(abaUrl);
  const [ticker, setTicker] = useState("BBAS3");
  const [consulta, setConsulta] = useState<ResumoAtivo | null>(null);
  const [yoc, setYoc] = useState<PontoYoc[]>([]);
  const [seriePreco, setSeriePreco] = useState<PontoHistorico[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [sinais, setSinais] = useState<SinalAtivo[]>([]);
  const [sinalAtivo, setSinalAtivo] = useState<SinalAtivo | null>(null);
  const [alvo, setAlvo] = useState("");
  const [alvosCarteira, setAlvosCarteira] = useState<Map<string, number>>(new Map());
  const ordemHist = useOrdenacao<"data" | "tipo" | "qtd" | "preco" | "valor">("data");

  useEffect(() => {
    setAba(abaUrl);
  }, [abaUrl]);

  const recarregarLista = useCallback(() => {
    void listarCarteira()
      .then((c) => {
        setCarteira(c);
        setErroLista(null);
      })
      .catch((e: unknown) => {
        setErroLista(e instanceof Error ? e.message : "Falha ao ler a carteira");
      });
  }, []);

  useEffect(() => {
    recarregarLista();
  }, [recarregarLista]);

  useEffect(() => {
    void lerAlvosAlocacao().then(setAlvosCarteira);
  }, []);

  useEffect(() => {
    const itens = (carteira?.ativas ?? [])
      .flatMap((g) => g.posicoes.map((p) => ({ ticker: p.ticker, categoria: p.categoria })))
      .filter((p) => p.categoria !== "Fundos de Investimento" && p.categoria !== "Renda Fixa" && p.categoria !== "Imóvel");
    if (!itens.length) {
      setSinais([]);
      return;
    }
    void lerSinaisLocais(itens).then(setSinais);
  }, [carteira]);

  const atualizar = useCallback(async (t: string) => {
    setTicker(t);
    setMsg(null);
    const r = await consultarAtivo(t);
    setConsulta(r);
    setYoc(r ? await evolucaoYoc(t) : []);
    setSeriePreco(await serieCotacao(t).catch(() => []));
    const sinal = await lerSinal(t, r?.categoria ?? "Ações").catch(() => null);
    setSinalAtivo(sinal);
    setAlvo(sinal?.alvoVenda != null ? sinal.alvoVenda.toLocaleString("pt-BR") : "");
    if (!r) setMsg(`Nenhuma operação encontrada para: ${t}`);
  }, []);

  useEffect(() => {
    if (abaUrl !== "historico") return;
    void atualizar(tickerUrl || "BBAS3");
  }, [abaUrl, tickerUrl, atualizar]);

  const recarregarMercado = useCallback(() => {
    recarregarLista();
    void atualizar(ticker);
  }, [atualizar, recarregarLista, ticker]);

  useMercadoAtualizado(recarregarMercado);

  const grupos = (aba === "ativa" ? carteira?.ativas : carteira?.inativas)
    ?.map((g) => ({
      ...g,
      posicoes: g.posicoes.filter((p) => passaRecorte(recorte, p.categoria)),
    }))
    .filter((g) => g.posicoes.length > 0);
  const nPos = useMemo(
    () => grupos?.reduce((s, g) => s + g.posicoes.length, 0) ?? 0,
    [grupos],
  );
  const bolsa = (grupos ?? []).filter((g) => g.grupo !== "Imóveis");
  const alocacao = useMemo(
    () => montarAlocacao(carteira?.variacaoGrupos ?? [], alvosCarteira),
    [carteira, alvosCarteira],
  );
  const totBolsa = bolsa.reduce(
    (s, g) => {
      for (const p of g.posicoes) {
        s.custo += p.valorInvestido;
        s.mercado += p.valorMercado ?? p.valorInvestido;
        s.proventos += p.proventosLiq;
      }
      return s;
    },
    { custo: 0, mercado: 0, proventos: 0 },
  );
  const rentBolsa = totBolsa.custo ? (totBolsa.mercado - totBolsa.custo + totBolsa.proventos) / totBolsa.custo : null;

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Módulo"
        title={abaUrl === "historico" ? "Histórico e análise de ativos" : "01 — Investimentos · Carteira"}
        description={
          abaUrl === "historico"
            ? "Ticker mestre, yield on cost e o histórico das operações. A cotação vem do histórico gravado no app."
            : "Carteira de bolsa, por classe. Imóvel fica no menu Imóveis."
        }
      />
      {erroLista ? <p className="mb-4 text-sm text-loss">{erroLista}</p> : null}

      {abaUrl === "historico" ? (
      <>
      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Histórico e análise do ativo
      </p>
      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void atualizar(ticker);
        }}
      >
        <label className="text-sm text-muted" htmlFor="ticker-mestre">
          Ticker mestre
        </label>
        <input
          id="ticker-mestre"
          list="tickers-carteira"
          value={ticker}
          onChange={(e) => setTicker(e.target.value.toUpperCase())}
          className="h-11 min-w-[8rem] rounded-md border border-input-border bg-input px-3 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          autoComplete="off"
        />
        <datalist id="tickers-carteira">
          {(carteira?.tickers ?? []).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <Button type="submit" size="sm">
          <Search className="size-3.5" />
          Atualizar histórico
        </Button>
        {msg ? <span className="text-sm text-warn">{msg}</span> : null}
      </form>

      {consulta ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Posição atual (qtd)" value={formatQtd(consulta.quantidade)} />
            <KpiCard label="Patrimônio / custo atual" value={formatBRL(consulta.valorInvestido)} />
            <KpiCard label="% na carteira total" value={formatPct(consulta.pctCarteira, 2)} />
            <KpiCard label="Preço médio" value={formatBRL(consulta.precoMedio)} />
            <KpiCard
              label="D.Y. (yield on cost)"
              value={formatPct(consulta.yieldOnCost, 2)}
              tom="gain"
            />
            <KpiCard
              label="Dividend yield atual (mercado)"
              value={formatPct(consulta.dividendYield, 2)}
              hint="Dividendos pagos em 12 meses ÷ cotação (Yahoo)"
            />
            <KpiCard label="Proventos acumulados (líq.)" value={formatBRL(consulta.proventosLiq)} />
            <KpiCard label="Lucro + proventos" value={formatBRL(consulta.lucroProventos)} />
            <KpiCard label="% na categoria" value={formatPct(consulta.pctCategoria, 1)} />
            <KpiCard label="Categoria" value={consulta.grupo} />
            <KpiCard label="Qtd de operações" value={String(consulta.qtdOperacoes)} />
            <KpiCard
              label="Último PM de venda"
              value={consulta.ultimaVendaPm != null ? formatBRL(consulta.ultimaVendaPm) : "—"}
            />
            <KpiCard
              label="Preço atual / mercado"
              value={consulta.precoAtual != null ? formatBRL(consulta.precoAtual) : "—"}
              hint={consulta.valorMercado != null ? formatBRL(consulta.valorMercado) : "Atualize posições no Dashboard"}
            />
            <KpiCard
              label="Dólar na compra (efetivo)"
              value={consulta.cotacaoCompra != null ? consulta.cotacaoCompra.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : "—"}
              hint="Média das notas deste ticker"
            />
            <KpiCard
              label="PTAX atual"
              value={consulta.ptaxAtual != null ? consulta.ptaxAtual.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : "—"}
              hint={
                consulta.cotacaoCompra && consulta.ptaxAtual
                  ? `Variação ${(((consulta.ptaxAtual - consulta.cotacaoCompra) / consulta.cotacaoCompra) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
                  : "Fechamento guardado no histórico local"
              }
            />
          </div>

          {seriePreco.length ? (
            <>
              <p className="mb-3 mt-8 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                Fechamento desde a entrada na carteira
              </p>
              <div className="mb-8 rounded-[16px] border border-border bg-surface p-3">
                <GraficoPrecoAtivo dados={seriePreco.map((p) => ({ data: p.data, preco: p.valor }))} />
              </div>
            </>
          ) : (
            <p className="mb-6 mt-6 text-sm text-subtle">
              Sem série de fechamento ainda. Ela começa na primeira compra e para quando a posição zera.
              <button
                type="button"
                className="ml-2 text-accent underline"
                onClick={() => {
                  setMsg("Gravando fechamentos…");
                  void cicloHistoricoNoturno()
                    .then(async (t) => {
                      setMsg(t);
                      setSeriePreco(await serieCotacao(ticker));
                    })
                    .catch((e: unknown) => setMsg(e instanceof Error ? e.message : "Falha no histórico"));
                }}
              >
                Gravar agora
              </button>
            </p>
          )}

          {yoc.length ? (
            <>
              <p className="mb-3 mt-8 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                Evolução do yield on cost
              </p>
              <div className="mb-8 rounded-[16px] border border-border bg-surface p-3">
                <GraficoYoc dados={yoc} />
              </div>
            </>
          ) : null}

          {sinalAtivo ? (
            <div className="mb-8 mt-6 rounded-[16px] border border-border bg-surface p-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Leitura do ativo</p>
              <p className="mt-2 text-sm text-fg">
                Mercado · <span className={sinalAtivo.orientacao === "Venda" ? "text-loss" : sinalAtivo.orientacao === "Compra" ? "text-gain" : ""}>{sinalAtivo.orientacao}</span>
                {" · "}
                {sinalAtivo.motivo}
              </p>
              <p className="mt-1 text-xs text-muted">
                Preço {sinalAtivo.preco != null ? formatBRL(sinalAtivo.preco) : "—"}
                {" · "}MM20 {sinalAtivo.mm20 != null ? formatBRL(sinalAtivo.mm20) : "—"}
                {" · "}MM50 {sinalAtivo.mm50 != null ? formatBRL(sinalAtivo.mm50) : "—"}
                {" · "}Tendência {sinalAtivo.tendencia}
              </p>
              <p className="mt-1 text-xs text-subtle">O Yahoo gratuito não entrega preço-alvo de analista. O alvo abaixo é o seu.</p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Preço alvo de venda
                  <CampoValor value={alvo} onChange={setAlvo} />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const preco = parseNumeroBR(alvo);
                    void salvarAlvoVenda(ticker, preco > 0 ? preco : null).then(() => atualizar(ticker));
                  }}
                >
                  Gravar alvo
                </Button>
              </div>
            </div>
          ) : null}

          <p className="mb-3 mt-8 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Histórico de operações
          </p>
          <div className="mb-10 overflow-x-auto rounded-lg border border-border">
            <table className="zebra min-w-[640px] w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                  <th className="px-3 py-2.5">
                    <button type="button" onClick={() => ordemHist.toggle("data")}>
                      Data{rotuloOrdem(ordemHist.chave === "data", ordemHist.dir)}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">
                    <button type="button" onClick={() => ordemHist.toggle("tipo")}>
                      Tipo{rotuloOrdem(ordemHist.chave === "tipo", ordemHist.dir)}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => ordemHist.toggle("qtd")}>
                      Quantidade{rotuloOrdem(ordemHist.chave === "qtd", ordemHist.dir)}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => ordemHist.toggle("preco")}>
                      Preço da operação{rotuloOrdem(ordemHist.chave === "preco", ordemHist.dir)}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => ordemHist.toggle("valor")}>
                      Valor total{rotuloOrdem(ordemHist.chave === "valor", ordemHist.dir)}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordemHist
                  .ordenar(
                    consulta.historico.filter((h) => dataNoPeriodo(h.data, periodo)),
                    (h, k) =>
                      k === "data" ? h.data : k === "tipo" ? h.tipo : k === "qtd" ? h.quantidade : k === "preco" ? h.preco : h.valor,
                  )
                  .map((h, i) => (
                  <tr key={`${h.data}-${h.tipo}-${i}`}>
                    <td className="px-3 py-2">{formatData(h.data)}</td>
                    <td className="px-3 py-2">{h.tipo}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatQtd(h.quantidade)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(h.preco)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(h.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      </>
      ) : null}

      {abaUrl !== "historico" ? (
      <>
      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Balanceamento da carteira
      </p>
      <p className="mb-3 text-xs text-muted">
        Os 100% são só a carteira de investimentos, a mercado, sem imóveis. O alvo é o percentual que cada categoria deve ocupar. O desvio atualiza quando a carteira muda.
      </p>
      <div className="mb-8 overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[720px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2">Categoria</th>
              <th className="px-3 py-2 text-right">Valor</th>
              <th className="px-3 py-2 text-right">Agora</th>
              <th className="px-3 py-2 text-right">Alvo</th>
              <th className="px-3 py-2">Desequilíbrio</th>
            </tr>
          </thead>
          <tbody>
            {alocacao.linhas.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-3 text-subtle">
                  Sem posição de investimento para balancear.
                </td>
              </tr>
            ) : (
              alocacao.linhas.map((l) => {
                const desvio = l.atualPct - l.alvoPct;
                const semAlvo = l.alvoPct <= 0;
                return (
                  <tr key={l.categoria}>
                    <td className="px-3 py-2 font-medium">{l.categoria}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(l.valor)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{l.atualPct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        defaultValue={l.alvoPct ? String(l.alvoPct).replace(".", ",") : ""}
                        key={`${l.categoria}-${l.alvoPct}`}
                        className="h-8 w-20 rounded-md border border-input-border bg-input px-2 text-right font-mono text-xs text-fg"
                        inputMode="decimal"
                        aria-label={`Alvo de ${l.categoria}`}
                        onBlur={(e) => {
                          const n = parseNumeroBR(e.target.value);
                          void salvarAlvoAlocacao(l.categoria, n).then(() => lerAlvosAlocacao().then(setAlvosCarteira));
                        }}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <div className="relative h-2 w-28 shrink-0 rounded-full bg-bg">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, l.atualPct)}%` }} />
                          {l.alvoPct > 0 ? (
                            <span className="absolute -top-0.5 h-3 w-px bg-fg" style={{ left: `${Math.min(100, l.alvoPct)}%` }} />
                          ) : null}
                        </div>
                        <span className={semAlvo ? "text-muted" : desvio > 0.05 ? "text-warn" : desvio < -0.05 ? "text-loss" : "text-gain"}>
                          {semAlvo
                            ? "Sem alvo"
                            : desvio > 0.05
                              ? `${desvio.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p. acima`
                              : desvio < -0.05
                                ? `${Math.abs(desvio).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p. abaixo`
                                : "No alvo"}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <p className={alocacao.somaAlvos > 0 && Math.abs(alocacao.somaAlvos - 100) > 0.05 ? "px-3 py-2 text-xs text-warn" : "px-3 py-2 text-xs text-muted"}>
          Soma dos alvos: {alocacao.somaAlvos.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
          {alocacao.somaAlvos > 0 && Math.abs(alocacao.somaAlvos - 100) > 0.05 ? " · precisa fechar 100%" : alocacao.somaAlvos > 0 ? " · fecha os 100%" : ""}
          {" · "}Total da carteira {formatBRL(alocacao.total)}
        </p>
      </div>

      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Sessão 1 — Bolsa de valores
      </p>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Custo em bolsa" value={formatBRL(totBolsa.custo)} />
        <KpiCard label="Mercado" value={formatBRL(totBolsa.mercado)} />
        <KpiCard label="Proventos" value={formatBRL(totBolsa.proventos)} />
        <KpiCard label="Rentabilidade (mercado + proventos)" value={formatPct(rentBolsa, 2)} />
      </div>
      <div className="mb-8">
        <CardsClasse
          dados={bolsa.map((g) => {
            const valor = g.posicoes.reduce((s, p) => s + (p.valorMercado ?? p.valorInvestido), 0);
            const card = (carteira?.variacaoGrupos ?? []).find((v) => v.grupo === g.grupo);
            return {
              classe: g.grupo,
              valor,
              variacaoPct: card?.variacaoPct,
              variacaoReais: card?.variacaoReais,
            };
          })}
        />
      </div>

      {sinais.length ? (
        <>
          <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Orientação pelo fechamento
          </p>
          <p className="mb-3 text-xs text-muted">
            Compra ou venda pela média de 20 e de 50 pregões do Yahoo, quando o histórico local ainda não tem esses fechamentos, mais o preço alvo que você gravar na análise do ativo.
          </p>
          <div className="mb-8 overflow-x-auto rounded-[16px] border border-border">
            <table className="zebra min-w-[640px] w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                  <th className="px-3 py-2">Ativo</th>
                  <th className="px-3 py-2">Mercado</th>
                  <th className="px-3 py-2">Tendência</th>
                  <th className="px-3 py-2">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {sinais.map((s) => (
                  <tr key={s.ticker}>
                    <td className="px-3 py-2">
                      <button type="button" className="font-medium text-accent" onClick={() => void navigate({ to: "/investimentos-historico", search: { ticker: s.ticker } })}>
                        {s.ticker}
                      </button>
                    </td>
                    <td className={s.orientacao === "Venda" ? "px-3 py-2 text-loss" : s.orientacao === "Compra" ? "px-3 py-2 text-gain" : "px-3 py-2"}>{s.orientacao}</td>
                    <td className="px-3 py-2">{s.tendencia}</td>
                    <td className="px-3 py-2 text-muted">{s.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Carteira {aba === "ativa" ? "ativa (qtd > 0)" : "inativa / histórico"} · {nPos} posições
      </p>

      {bolsa.map((g) => (
        <TabelaCarteira
          key={g.grupo}
          grupo={g.grupo}
          posicoes={g.posicoes}
          onTicker={(t) => void navigate({ to: "/investimentos-historico", search: { ticker: t } })}
        />
      ))}
      </>
      ) : null}
    </div>
  );
}
