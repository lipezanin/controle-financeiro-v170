import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SelectCadastro } from "@/components/select-cadastro";
import { ConferenciaCaixaPainel } from "@/components/conferencia-caixa";
import { ExtratoInternacional } from "@/components/extrato-internacional";
import { FormRfInternacional } from "@/components/form-rf-internacional";
import { LancamentosRapidos, type AbaLancamento } from "@/components/lancamentos";
import { NotaCorretagem } from "@/components/nota-corretagem";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { usePeriodo } from "@/hooks/periodo-context";
import { useMercadoAtualizado } from "@/hooks/use-mercado-atualizado";
import { formatBRL, formatData } from "@/lib/financeiro/format";
import { dataNoPeriodo } from "@/lib/financeiro/periodo";
import { cn } from "@/lib/utils";
import { erroHumano } from "@/lib/financeiro/erro";
import {
  atualizarDespesa,
  atualizarRendimento,
  atualizarTransacao,
  excluirDespesas,
  excluirRendimentos,
  excluirTodasDespesas,
  excluirTodasTransacoes,
  excluirTodosRendimentos,
  excluirTransacoes,
  listarDespesas,
  listarRendimentos,
  listarTransacoes,
  type LinhaDespesa,
  type LinhaRendimento,
  type LinhaTransacao,
} from "@/services/lancamento-service";
import {
  atualizarMovimento,
  excluirMovimentos,
  excluirTodosMovimentos,
  resumirCaixa,
  type MovimentoCaixa,
} from "@/services/caixa-service";
import { formatNumeroBR, parseNumeroBR } from "@/utils/numeros-br";

const TIPOS = [
  "nota",
  "extrato",
  "imovel",
  "tx",
  "desp",
  "rend",
  "caixa",
  "conferencia",
  "nota_int",
  "extrato_int",
  "rf_int",
  "tx_int",
  "extrato_corretora",
] as const;
type TipoAba = (typeof TIPOS)[number];

const META: Record<TipoAba, { title: string; desc: string }> = {
  nota: {
    title: "Nota de corretagem",
    desc: "Origem nacional ou internacional. Uma ordem no início; as demais entram em Adicionar transação.",
  },
  extrato: { title: "Extrato bancário", desc: "Várias linhas de rendimento da mesma instituição, em um único confirmar." },
  imovel: { title: "Lançar imóvel", desc: "Parcela ou aquisição. ITBI e cartório entram no custo médio." },
  tx: { title: "Transação avulsa", desc: "Compra, venda e demais movimentações da carteira." },
  desp: { title: "Despesas", desc: "Despesas do fluxo financeiro." },
  rend: { title: "Rendimentos", desc: "Rendimentos, aluguéis e demais entradas." },
  caixa: { title: "Caixa físico", desc: "Depósito e saque em espécie." },
  conferencia: { title: "Conferência de caixa", desc: "Contagem da gaveta. A diferença só vira lançamento se você pedir o ajuste." },
  nota_int: {
    title: "Nota internacional",
    desc: "Ordens em USD. Cabeçalho em R$, IOF e spread definem a cotação efetiva da remessa.",
  },
  extrato_int: {
    title: "Extrato internacional",
    desc: "Dividendos e interest em USD, convertidos pela cotação informada. Entram no IRPFM pelo tipo de rendimento.",
  },
  rf_int: {
    title: "Renda fixa internacional",
    desc: "Bonds e Treasuries. Custo em reais = conversão + IOF + spread.",
  },
  tx_int: {
    title: "Transação avulsa internacional",
    desc: "Compra ou venda fora da nota, com a mesma regra de câmbio efetivo.",
  },
  extrato_corretora: {
    title: "Extrato da corretora",
    desc: "Proventos e créditos recebidos na corretora. O extrato do banco fica em Financeiro.",
  },
};

const campo = "h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

type Aviso = { texto: string; tabela?: "transacoes" | "despesas" | "rendimentos" | "caixa"; ids?: number[] };

export const Route = createFileRoute("/lancamentos")({
  validateSearch: (s: Record<string, unknown>) => ({
    tipo: (TIPOS.includes(String(s.tipo) as TipoAba) ? s.tipo : null) as TipoAba | null,
  }),
  component: Pagina,
});

const PORTAS: { tipo: TipoAba | "cambio" | "fundo" | "transferencia" | "imovel" | "custo" | "manutencao"; titulo: string; texto: string; to: string }[] = [
  { tipo: "nota", titulo: "Nota de corretagem", texto: "Compra e venda em bolsa, nacional ou internacional.", to: "/lancar-nota" },
  { tipo: "extrato_corretora", titulo: "Provento na corretora", texto: "Dividendo, JCP e rendimento creditado na corretora.", to: "/lancar-provento" },
  { tipo: "extrato", titulo: "Crédito no banco", texto: "Entrada no extrato bancário.", to: "/lancar-credito" },
  { tipo: "rend", titulo: "Rendimento", texto: "Aluguel, pró-labore e demais entradas.", to: "/lancar-rendimento" },
  { tipo: "desp", titulo: "Despesa", texto: "Gasto do fluxo financeiro.", to: "/lancar-despesa" },
  { tipo: "transferencia", titulo: "Transferência", texto: "Move o valor entre contas, inclusive o caixa físico e outra moeda.", to: "/transferencia" },
  { tipo: "caixa", titulo: "Caixa físico", texto: "Depósito ou saque em espécie.", to: "/lancar-caixa" },
  { tipo: "conferencia", titulo: "Conferir o caixa", texto: "Contagem da gaveta.", to: "/lancar-conferencia" },
  { tipo: "cambio", titulo: "Câmbio", texto: "Compra de moeda que ainda não virou ativo.", to: "/cambio" },
  { tipo: "fundo", titulo: "Fundo de investimento", texto: "Aplicação, resgate e come-cotas.", to: "/fundos" },
  { tipo: "rf_int", titulo: "Renda fixa internacional", texto: "Bond ou Treasury.", to: "/lancar-rf-int" },
  { tipo: "imovel", titulo: "Imóvel — aquisição", texto: "Parcela, compra, doação ou herança.", to: "/imoveis-aquisicao" },
  { tipo: "custo", titulo: "Imóvel — imposto e corretagem", texto: "ITBI, cartório e corretagem entram no custo.", to: "/imoveis-custo" },
  { tipo: "manutencao", titulo: "Imóvel — manutenção", texto: "Reforma e manutenção do imóvel.", to: "/imoveis-manutencao" },
];

function PortaLancamento() {
  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Lançamentos"
        title="Novo lançamento"
        description="O valor entra uma vez. A tela escolhida grava na conta, na carteira, no imposto ou no caixa, conforme o tipo. Não lance o mesmo valor em dois lugares."
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {PORTAS.map((p) => (
          <Link key={p.to} to={p.to as never} className="rounded-[16px] border border-border bg-surface p-4 hover:border-accent">
            <p className="text-sm font-medium text-fg">{p.titulo}</p>
            <p className="mt-1 text-xs text-muted">{p.texto}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Pagina() {
  const { tipo } = Route.useSearch();
  if (!tipo) return <PortaLancamento />;
  return <TelaLancamento tipo={tipo} />;
}

export function TelaLancamento({ tipo }: { tipo: TipoAba }) {
  const { periodo } = usePeriodo();
  const [txs, setTxs] = useState<LinhaTransacao[]>([]);
  const [desps, setDesps] = useState<LinhaDespesa[]>([]);
  const [rends, setRends] = useState<LinhaRendimento[]>([]);
  const [cx, setCx] = useState<MovimentoCaixa[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  function publicado(info?: Aviso) {
    void carregar();
    if (info?.texto) setAviso(info);
  }

  async function desfazer() {
    if (!aviso?.ids?.length || !aviso.tabela) return;
    if (aviso.tabela === "transacoes") await excluirTransacoes(aviso.ids);
    if (aviso.tabela === "despesas") await excluirDespesas(aviso.ids);
    if (aviso.tabela === "rendimentos") await excluirRendimentos(aviso.ids);
    if (aviso.tabela === "caixa") await excluirMovimentos(aviso.ids);
    setAviso(null);
    setMsg("Lançamento desfeito.");
    await carregar();
  }

  const carregar = useCallback(async () => {
    const [t, d, r, c] = await Promise.all([
      listarTransacoes(),
      listarDespesas(),
      listarRendimentos(),
      resumirCaixa(),
    ]);
    setTxs(t);
    setDesps(d);
    setRends(r);
    setCx(c.movimentos);
    const vivos = new Set<number>([
      ...t.map((x) => x.id),
      ...d.map((x) => x.id),
      ...r.map((x) => x.id),
      ...c.movimentos.map((x) => x.id),
    ]);
    setSel((atual) => atual.filter((id) => vivos.has(id)));
  }, []);

  useEffect(() => {
    void carregar().catch((e: unknown) => setErro(erroHumano(e instanceof Error ? e.message : "Falha")));
  }, [carregar]);

  useMercadoAtualizado(() => {
    void carregar().catch(() => undefined);
  });

  const linhasTx = useMemo(() => txs.filter((x) => dataNoPeriodo(x.data, periodo)), [txs, periodo]);
  const linhasDesp = useMemo(
    () => desps.filter((x) => dataNoPeriodo(x.vencimento, periodo)),
    [desps, periodo],
  );
  const linhasRend = useMemo(() => rends.filter((x) => dataNoPeriodo(x.data, periodo)), [rends, periodo]);
  const linhasCx = useMemo(() => cx.filter((x) => dataNoPeriodo(x.data, periodo)), [cx, periodo]);

  async function onExcluirSel() {
    if (!sel.length) return;
    if (!window.confirm(`Excluir ${sel.length} registro(s)?`)) return;
    if (tipo === "tx") await excluirTransacoes(sel);
    if (tipo === "desp") await excluirDespesas(sel);
    if (tipo === "rend") await excluirRendimentos(sel);
    if (tipo === "caixa") await excluirMovimentos(sel);
    setMsg("Excluídos.");
    await carregar();
  }

  async function onExcluirTudo() {
    if (confirmar !== "EXCLUIR") {
      setErro("Digite EXCLUIR para apagar a tabela inteira.");
      return;
    }
    if (tipo === "tx") await excluirTodasTransacoes();
    if (tipo === "desp") await excluirTodasDespesas();
    if (tipo === "rend") await excluirTodosRendimentos();
    if (tipo === "caixa") await excluirTodosMovimentos();
    setConfirmar("");
    setMsg("Tabela esvaziada.");
    await carregar();
  }

  const mostraDiario = tipo === "desp" || tipo === "rend" || tipo === "caixa";
  const notaUnificada = tipo === "nota" || tipo === "nota_int" || tipo === "tx" || tipo === "tx_int";
  const abaForm =
    tipo === "extrato_corretora"
      ? "extrato"
      : tipo === "conferencia" || tipo === "extrato_int" || tipo === "rf_int" || notaUnificada
        ? null
        : (tipo as AbaLancamento);
  const meta = META[tipo];

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker={tipo === "desp" || tipo === "rend" ? "Financeiro" : "Lançamentos"}
        title={meta.title}
        description={meta.desc}
      />
      {aviso ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border bg-surface px-3 py-2 text-sm">
          <span>{aviso.texto}</span>
          {aviso.ids?.length ? (
            <Button type="button" size="sm" variant="secondary" onClick={() => void desfazer()}>
              Desfazer
            </Button>
          ) : null}
        </div>
      ) : null}
      {erro ? <p className="mb-2 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-2 text-sm text-gain">{msg}</p> : null}

      {tipo === "conferencia" ? (
        <ConferenciaCaixaPainel onAjuste={() => void carregar()} />
      ) : notaUnificada ? (
        <NotaCorretagem
          origemInicial={tipo === "nota_int" || tipo === "tx_int" ? "Internacional" : "Nacional"}
          onOk={publicado}
        />
      ) : tipo === "extrato_int" ? (
        <ExtratoInternacional onOk={publicado} />
      ) : tipo === "rf_int" ? (
        <FormRfInternacional onOk={publicado} />
      ) : (
        <LancamentosRapidos abaFixa={abaForm ?? "tx"} onOk={publicado} />
      )}

      {mostraDiario ? (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={!sel.length} onClick={() => void onExcluirSel()}>
              Excluir selecionados ({sel.length})
            </Button>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Apagar tabela (digite EXCLUIR)
              <input className={campo} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} />
            </label>
            <Button type="button" size="sm" variant="secondary" onClick={() => void onExcluirTudo()}>
              Excluir todos
            </Button>
          </div>

          <div className="mt-4 overflow-x-auto rounded-[16px] border border-border">
            {tipo === "desp" ? (
              <TabelaSimples
                cols={["Venc.", "Cat.", "Descrição", "Valor", "Sit."]}
                rows={linhasDesp.map((x) => [x.id, formatData(x.vencimento), x.categoria, x.descricao, formatBRL(x.valor), x.situacao])}
                sel={sel}
                setSel={setSel}
                editId={editId}
                onEdit={setEditId}
                editor={
                  editId
                    ? (id) => {
                        const x = linhasDesp.find((d) => d.id === id);
                        if (!x) return null;
                        return (
                          <EditorDesp
                            linha={x}
                            onCancel={() => setEditId(null)}
                            onOk={async (v) => {
                              await atualizarDespesa(x.id, v);
                              setEditId(null);
                              await carregar();
                            }}
                          />
                        );
                      }
                    : undefined
                }
              />
            ) : null}

            {tipo === "rend" ? (
              <TabelaSimples
                cols={["Data", "Tipo", "Ticker", "Valor"]}
                rows={linhasRend.map((x) => [x.id, formatData(x.data), x.tipo, x.ticker, formatBRL(x.valor)])}
                sel={sel}
                setSel={setSel}
                editId={editId}
                onEdit={setEditId}
                editor={
                  editId
                    ? (id) => {
                        const x = linhasRend.find((d) => d.id === id);
                        if (!x) return null;
                        return (
                          <EditorRend
                            linha={x}
                            onCancel={() => setEditId(null)}
                            onOk={async (v) => {
                              await atualizarRendimento(x.id, v);
                              setEditId(null);
                              await carregar();
                            }}
                          />
                        );
                      }
                    : undefined
                }
              />
            ) : null}

            {tipo === "caixa" ? (
              <TabelaSimples
                cols={["Data", "Tipo", "Valor", "Descrição"]}
                rows={linhasCx.map((x) => [x.id, formatData(x.data), x.tipo, formatBRL(x.valor), x.descricao])}
                sel={sel}
                setSel={setSel}
                editId={editId}
                onEdit={setEditId}
                editor={
                  editId
                    ? (id) => {
                        const x = linhasCx.find((d) => d.id === id);
                        if (!x) return null;
                        return (
                          <EditorCx
                            linha={x}
                            onCancel={() => setEditId(null)}
                            onOk={async (v) => {
                              await atualizarMovimento(x.id, v);
                              setEditId(null);
                              await carregar();
                            }}
                          />
                        );
                      }
                    : undefined
                }
              />
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

function chaveCelula(v: string | number | null | undefined): string | number {
  if (typeof v === "number") return v;
  const s = String(v ?? "");
  const data = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (data) return `${data[3]}-${data[2]}-${data[1]}`;
  const dinheiro = s.replace(/\s/g, "").replace("R$", "");
  if (/^-?[\d.]+,\d{2}$/.test(dinheiro)) return Number(dinheiro.replace(/\./g, "").replace(",", "."));
  return s;
}

function TabelaSimples({
  cols,
  rows,
  sel,
  setSel,
  editId,
  onEdit,
  editor,
}: {
  cols: string[];
  rows: (string | number | null | undefined)[][];
  sel: number[];
  setSel: (n: number[]) => void;
  editId: number | null;
  onEdit: (id: number) => void;
  editor?: (id: number) => React.ReactNode;
}) {
  const ids = rows.map((r) => Number(r[0]));
  const [col, setCol] = useState(0);
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const ordenadas = useMemo(() => {
    const sinal = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = chaveCelula(a[col + 1]);
      const vb = chaveCelula(b[col + 1]);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * sinal;
      return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * sinal;
    });
  }, [rows, col, dir]);
  return (
    <table className="zebra min-w-[720px] w-full text-left text-xs">
      <thead>
        <tr className="bg-surface-2 text-[11px] uppercase tracking-[0.12em] text-muted">
          <th className="px-2 py-2">
            <input
              type="checkbox"
              checked={sel.length === ids.length && ids.length > 0}
              onChange={(e) => setSel(e.target.checked ? ids : [])}
            />
          </th>
          {cols.map((c, i) => (
            <th key={c} className="px-2 py-2">
              <button
                type="button"
                onClick={() => {
                  if (col === i) setDir((d) => (d === "asc" ? "desc" : "asc"));
                  else {
                    setCol(i);
                    setDir("asc");
                  }
                }}
              >
                {c}
                {col === i ? (dir === "asc" ? " ↑" : " ↓") : ""}
              </button>
            </th>
          ))}
          <th className="px-2 py-2" />
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((r) => {
          const id = Number(r[0]);
          return (
            <tr key={id}>
              <td className="px-2 py-1.5">
                <input
                  type="checkbox"
                  checked={sel.includes(id)}
                  onChange={(e) => setSel(e.target.checked ? [...sel, id] : sel.filter((i) => i !== id))}
                />
              </td>
              {editId === id && editor ? (
                editor(id)
              ) : (
                <>
                  {r.slice(1).map((c, i) => (
                    <td key={i} className={cn("px-2 py-1.5", i === 0 && "font-mono")}>
                      {c ?? "—"}
                    </td>
                  ))}
                  <td className="px-2 py-1.5">
                    <button type="button" className="text-accent" onClick={() => onEdit(id)}>
                      Editar
                    </button>
                  </td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function EditorTx({
  linha,
  onCancel,
  onOk,
}: {
  linha: LinhaTransacao;
  onCancel: () => void;
  onOk: (v: {
    data: string;
    tipo: string;
    categoria: string;
    ticker: string;
    quantidade: number;
    valorBrl: number;
  }) => Promise<void>;
}) {
  const [data, setData] = useState(linha.data);
  const [tipo, setTipo] = useState(linha.tipo);
  const [categoria, setCategoria] = useState(linha.categoria ?? "");
  const [ticker, setTicker] = useState(linha.ticker ?? "");
  const [qtd, setQtd] = useState(formatNumeroBR(linha.quantidade ?? 0, 6).replace(/,?0+$/, "") || String(linha.quantidade ?? ""));
  const [valor, setValor] = useState(formatNumeroBR(linha.valorBrl ?? 0));
  return (
    <>
      <td className="px-1 py-1" colSpan={7}>
        <div className="flex flex-wrap gap-1">
          <input className={campo} type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <div className="w-40">
            <SelectCadastro sessao="tipo_movimentacao" value={tipo} onChange={setTipo} className={campo} />
          </div>
          <input className={campo} value={ticker} onChange={(e) => setTicker(e.target.value)} />
          <div className="w-48">
            <SelectCadastro sessao="categoria_investimento" value={categoria} onChange={setCategoria} className={campo} />
          </div>
          <div className="w-28">
            <CampoValor className="h-10" modo="qtd" value={qtd} onChange={setQtd} />
          </div>
          <div className="w-36">
            <CampoValor className="h-10" value={valor} onChange={setValor} />
          </div>
          <Button
            size="sm"
            onClick={() =>
              void onOk({
                data,
                tipo,
                categoria,
                ticker,
                quantidade: parseNumeroBR(qtd),
                valorBrl: parseNumeroBR(valor),
              })
            }
          >
            Salvar
          </Button>
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </td>
    </>
  );
}

function EditorDesp({
  linha,
  onCancel,
  onOk,
}: {
  linha: LinhaDespesa;
  onCancel: () => void;
  onOk: (v: {
    vencimento: string;
    categoria: string;
    descricao: string;
    valor: number;
    pagamento?: string;
  }) => Promise<void>;
}) {
  const [vencimento, setV] = useState(linha.vencimento);
  const [categoria, setC] = useState(linha.categoria ?? "");
  const [descricao, setD] = useState(linha.descricao ?? "");
  const [valor, setValor] = useState(formatNumeroBR(linha.valor));
  const [pagamento, setP] = useState(linha.pagamento ?? "");
  return (
    <td className="px-1 py-1" colSpan={6}>
      <div className="flex flex-wrap gap-1">
        <input className={campo} type="date" value={vencimento} onChange={(e) => setV(e.target.value)} />
        <div className="w-48">
          <SelectCadastro sessao="categoria_despesa" value={categoria} onChange={setC} className={campo} />
        </div>
        <input className={campo} value={descricao} onChange={(e) => setD(e.target.value)} />
        <div className="w-36">
          <CampoValor className="h-10" value={valor} onChange={setValor} />
        </div>
        <input className={campo} type="date" value={pagamento} onChange={(e) => setP(e.target.value)} />
        <Button
          size="sm"
          onClick={() =>
            void onOk({
              vencimento,
              categoria,
              descricao,
              valor: parseNumeroBR(valor),
              pagamento,
            })
          }
        >
          Salvar
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </td>
  );
}

function EditorRend({
  linha,
  onCancel,
  onOk,
}: {
  linha: LinhaRendimento;
  onCancel: () => void;
  onOk: (v: { data: string; tipo: string; ticker: string; valor: number }) => Promise<void>;
}) {
  const [data, setData] = useState(linha.data);
  const [tipo, setTipo] = useState(linha.tipo ?? "");
  const [ticker, setTicker] = useState(linha.ticker ?? "");
  const [valor, setValor] = useState(formatNumeroBR(linha.valor));
  return (
    <td className="px-1 py-1" colSpan={5}>
      <div className="flex flex-wrap gap-1">
        <input className={campo} type="date" value={data} onChange={(e) => setData(e.target.value)} />
        <div className="w-56">
          <SelectCadastro sessao="tipo_rendimento" value={tipo} onChange={setTipo} className={campo} />
        </div>
        <input className={campo} value={ticker} onChange={(e) => setTicker(e.target.value)} />
        <div className="w-36">
          <CampoValor className="h-10" value={valor} onChange={setValor} />
        </div>
        <Button
          size="sm"
          onClick={() => void onOk({ data, tipo, ticker, valor: parseNumeroBR(valor) })}
        >
          Salvar
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </td>
  );
}

function EditorCx({
  linha,
  onCancel,
  onOk,
}: {
  linha: MovimentoCaixa;
  onCancel: () => void;
  onOk: (v: { data: string; tipo: "Depósito" | "Saque"; valor: number; descricao?: string }) => Promise<void>;
}) {
  const [data, setData] = useState(linha.data);
  const [tipo, setTipo] = useState(linha.tipo);
  const [valor, setValor] = useState(formatNumeroBR(linha.valor));
  const [descricao, setD] = useState(linha.descricao ?? "");
  return (
    <td className="px-1 py-1" colSpan={5}>
      <div className="flex flex-wrap gap-1">
        <input className={campo} type="date" value={data} onChange={(e) => setData(e.target.value)} />
        <select className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as "Depósito" | "Saque")}>
          <option>Depósito</option>
          <option>Saque</option>
        </select>
        <div className="w-36">
          <CampoValor className="h-10" value={valor} onChange={setValor} />
        </div>
        <input className={campo} value={descricao} onChange={(e) => setD(e.target.value)} />
        <Button
          size="sm"
          onClick={() =>
            void onOk({
              data,
              tipo,
              valor: parseNumeroBR(valor),
              descricao,
            })
          }
        >
          Salvar
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </td>
  );
}
