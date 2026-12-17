import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { BarraExclusao } from "@/components/barra-exclusao";
import { GraficoPrecoAtivo } from "@/components/graficos-financeiro";
import { SectionTitle } from "@/components/section-title";
import { SelectConta } from "@/components/select-conta";
import { Button } from "@/components/ui/button";
import { formatBRL, formatData, formatQtd } from "@/lib/financeiro/format";
import { rotuloOrdem, useOrdenacao } from "@/hooks/use-ordenacao";
import {
  aplicarFundo,
  atualizarCotasCvm,
  editarMovimentoFundo,
  excluirMovimentoFundo,
  lancarComeCotas,
  listarFundos,
  listarMovimentos,
  resgatarFundo,
  serieValorFundo,
  type Fundo,
  type MovimentoFundo,
} from "@/services/fundos-service";

export const Route = createFileRoute("/fundos")({
  component: Pagina,
});

const campo = "h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

function Pagina() {
  const [fundos, setFundos] = useState<Fundo[]>([]);
  const [sel, setSel] = useState<number>(0);
  const [movs, setMovs] = useState<MovimentoFundo[]>([]);
  const [serie, setSerie] = useState<{ data: string; preco: number }[]>([]);
  const [editId, setEditId] = useState(0);
  const [editData, setEditData] = useState("");
  const [editValor, setEditValor] = useState("");
  const [editCotas, setEditCotas] = useState("");
  const [editCota, setEditCota] = useState("");
  const [editIr, setEditIr] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<number[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const ordemFundo = useOrdenacao<"nome" | "cnpj" | "cotas" | "media" | "atual" | "data" | "custo" | "mercado" | "status">("nome");
  const fundosOrd = ordemFundo.ordenar(fundos, (f, k) => {
    if (k === "nome") return f.nome;
    if (k === "cnpj") return f.cnpj;
    if (k === "cotas") return f.cotas;
    if (k === "media") return f.cotaMedia;
    if (k === "atual") return f.cotaAtual;
    if (k === "data") return f.dataCota;
    if (k === "custo") return f.custo;
    if (k === "mercado") return f.valorMercado;
    return f.status;
  });
  const ordemMov = useOrdenacao<"data" | "tipo" | "cotas" | "cota" | "bruto" | "ir" | "liq">("data");
  const movsOrd = ordemMov.ordenar(movs, (m, k) => {
    if (k === "data") return m.data;
    if (k === "tipo") return m.tipo;
    if (k === "cotas") return m.cotas;
    if (k === "cota") return m.cota;
    if (k === "bruto") return m.valorBruto;
    if (k === "ir") return m.ir;
    return m.valorLiquido;
  });

  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [classe, setClasse] = useState("Multimercado");
  const [instituicao, setInstituicao] = useState("");
  const [contaId, setContaId] = useState(0);
  const [dataApl, setDataApl] = useState(() => new Date().toISOString().slice(0, 10));
  const [valor, setValor] = useState("");
  const [cotaApl, setCotaApl] = useState("");

  const [dataRes, setDataRes] = useState(() => new Date().toISOString().slice(0, 10));
  const [cotasRes, setCotasRes] = useState("");
  const [cotaRes, setCotaRes] = useState("");
  const [irRes, setIrRes] = useState("");

  const [dataCc, setDataCc] = useState(() => new Date().toISOString().slice(0, 10));
  const [cotaCc, setCotaCc] = useState("");
  const [irCc, setIrCc] = useState("");

  const carregar = useCallback(async () => {
    const lista = await listarFundos();
    setFundos(lista);
    setSel((atual) => atual || lista.find((f) => f.status === "Ativo")?.id || lista[0]?.id || 0);
  }, []);

  useEffect(() => {
    void carregar().catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler fundos"));
  }, [carregar]);

  useEffect(() => {
    if (!sel) {
      setMovs([]);
      setSerie([]);
      return;
    }
    void listarMovimentos(sel).then(setMovs);
    void serieValorFundo(sel).then(setSerie);
  }, [sel, fundos]);

  const fundo = fundos.find((f) => f.id === sel) ?? null;

  async function onAplicar() {
    setErro(null);
    setMsg(null);
    try {
      await aplicarFundo({ nome, cnpj, classe, instituicao, contaId, data: dataApl, valor, cota: cotaApl });
      setValor("");
      setCotaApl("");
      setMsg("Aplicação lançada. As cotas entram na posição deste fundo.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha na aplicação");
    }
  }

  async function onResgate() {
    setErro(null);
    setMsg(null);
    try {
      await resgatarFundo({ fundoId: sel, data: dataRes, cotas: cotasRes, cota: cotaRes, ir: irRes || "0" });
      setCotasRes("");
      setCotaRes("");
      setIrRes("");
      setMsg("Resgate lançado. O lucro usa a cota média e o valor líquido volta para a conta.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha no resgate");
    }
  }

  async function onComeCotas() {
    setErro(null);
    setMsg(null);
    try {
      await lancarComeCotas({ fundoId: sel, data: dataCc, cota: cotaCc, ir: irCc });
      setCotaCc("");
      setIrCc("");
      setMsg("Come-cotas lançado. Reduz cotas e não entra dinheiro na conta.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha no come-cotas");
    }
  }

  async function onCvm() {
    setErro(null);
    setMsg("Buscando a cota do dia na CVM…");
    try {
      const n = await atualizarCotasCvm();
      setMsg(`Cota atualizada em ${n} fundo(s). O valor de mercado é cotas × cota do dia.`);
      await carregar();
    } catch (e) {
      setMsg(null);
      setErro(e instanceof Error ? e.message : "A CVM não devolveu a cota");
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Investimentos"
        title="Fundos de investimento"
        description="Aplicação, resgate e come-cotas. A posição é em cotas, pelo CNPJ. O valor de mercado é a quantidade de cotas vezes a cota do dia."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={() => void onCvm()}>
          Atualizar cota pela CVM
        </Button>
        <p className="text-xs text-muted">Usa o informe diário público. Sem CNPJ, a cota fica a que você informou no lançamento.</p>
      </div>

      <div className="mb-8 overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[760px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2"><button type="button" onClick={() => ordemFundo.toggle("nome")}>Fundo{rotuloOrdem(ordemFundo.chave === "nome", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2"><button type="button" onClick={() => ordemFundo.toggle("cnpj")}>CNPJ{rotuloOrdem(ordemFundo.chave === "cnpj", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemFundo.toggle("cotas")}>Cotas{rotuloOrdem(ordemFundo.chave === "cotas", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemFundo.toggle("media")}>Cota média{rotuloOrdem(ordemFundo.chave === "media", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemFundo.toggle("atual")}>Cota atual{rotuloOrdem(ordemFundo.chave === "atual", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2"><button type="button" onClick={() => ordemFundo.toggle("data")}>Data da cota{rotuloOrdem(ordemFundo.chave === "data", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemFundo.toggle("custo")}>Custo{rotuloOrdem(ordemFundo.chave === "custo", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemFundo.toggle("mercado")}>Mercado{rotuloOrdem(ordemFundo.chave === "mercado", ordemFundo.dir)}</button></th>
              <th className="px-3 py-2"><button type="button" onClick={() => ordemFundo.toggle("status")}>Status{rotuloOrdem(ordemFundo.chave === "status", ordemFundo.dir)}</button></th>
            </tr>
          </thead>
          <tbody>
            {fundosOrd.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-3 text-subtle">
                  Nenhum fundo lançado.
                </td>
              </tr>
            ) : (
              fundosOrd.map((f) => (
                <tr key={f.id} className={f.id === sel ? "bg-accent/10" : undefined} onClick={() => setSel(f.id)}>
                  <td className="px-3 py-2">
                    <button type="button" className="font-medium text-accent" onClick={() => setSel(f.id)}>
                      {f.nome}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-muted">{f.cnpj || "—"}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatQtd(f.cotas)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{f.cotaMedia != null ? f.cotaMedia.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 6 }) : "—"}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{f.cotaAtual != null ? f.cotaAtual.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 6 }) : "—"}</td>
                  <td className="px-3 py-2 text-muted">{f.dataCota ? formatData(f.dataCota) : "—"}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(f.custo)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(f.valorMercado)}</td>
                  <td className="px-3 py-2">{f.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Aplicação</p>
      <div className="mb-8 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Fundo
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          CNPJ
          <input className={campo} value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0001-00" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Classe
          <select className={campo} value={classe} onChange={(e) => setClasse(e.target.value)}>
            {["Renda fixa", "Multimercado", "Ações", "Cambial", "Previdência"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Instituição
          <input className={campo} value={instituicao} onChange={(e) => setInstituicao(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Conta de onde saiu
          <SelectConta value={contaId} onChange={(id) => setContaId(id)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Data
          <input type="date" className={campo} value={dataApl} onChange={(e) => setDataApl(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Valor aplicado
          <CampoValor value={valor} onChange={setValor} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Cota do dia
          <CampoValor value={cotaApl} onChange={setCotaApl} casas={6} />
        </label>
        <div className="flex items-end">
          <Button type="button" onClick={() => void onAplicar()}>
            Lançar aplicação
          </Button>
        </div>
      </div>

      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Resgate {fundo ? `· ${fundo.nome}` : ""}
      </p>
      <div className="mb-8 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
          Fundo
          <select className={campo} value={sel || ""} onChange={(e) => setSel(Number(e.target.value))}>
            <option value="">Escolha</option>
            {fundos.filter((f) => f.cotas > 0).map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome} · {formatQtd(f.cotas)} cotas
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Data
          <input type="date" className={campo} value={dataRes} onChange={(e) => setDataRes(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Cotas resgatadas
          <CampoValor value={cotasRes} onChange={setCotasRes} casas={6} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Cota do dia
          <CampoValor value={cotaRes} onChange={setCotaRes} casas={6} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          IR retido
          <CampoValor value={irRes} onChange={setIrRes} />
        </label>
        <div className="flex items-end lg:col-span-2">
          <Button type="button" onClick={() => void onResgate()} disabled={!sel}>
            Lançar resgate
          </Button>
        </div>
      </div>

      <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Come-cotas</p>
      <p className="mb-3 text-sm text-muted">
        Maio e novembro. Informe o imposto. O aplicativo reduz as cotas correspondentes e não trata isso como venda nem como dinheiro na conta.
      </p>
      <div className="mb-8 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Data
          <input type="date" className={campo} value={dataCc} onChange={(e) => setDataCc(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Cota do dia
          <CampoValor value={cotaCc} onChange={setCotaCc} casas={6} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Imposto
          <CampoValor value={irCc} onChange={setIrCc} />
        </label>
        <div className="flex items-end">
          <Button type="button" variant="secondary" onClick={() => void onComeCotas()} disabled={!sel}>
            Lançar come-cotas
          </Button>
        </div>
      </div>

      {serie.length > 1 ? (
        <>
          <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Evolução do valor {fundo ? `· ${fundo.nome}` : ""}
          </p>
          <p className="mb-3 text-xs text-muted">Cotas que você tinha em cada dia vezes a cota daquele dia. A série vem da CVM e dos lançamentos.</p>
          <div className="mb-8 rounded-[16px] border border-border bg-surface p-3">
            <GraficoPrecoAtivo dados={serie} nome="Valor" />
          </div>
        </>
      ) : null}

      {movs.length ? (
        <>
          <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Movimentos do fundo selecionado</p>
          <BarraExclusao
            selecionados={marcados.length}
            onExcluirSelecionados={async () => {
              if (!marcados.length || !window.confirm(`Excluir ${marcados.length} movimento(s)?`)) return;
              for (const id of marcados) await excluirMovimentoFundo(id);
              setMarcados([]);
              await carregar();
            }}
            onExcluirTodos={async () => {
              for (const m of movs) await excluirMovimentoFundo(m.id);
              setMarcados([]);
              await carregar();
            }}
          />
          <div className="overflow-x-auto rounded-[16px] border border-border">
            <table className="zebra min-w-[640px] w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                  <th className="px-3 py-2" />
                  <th className="px-3 py-2"><button type="button" onClick={() => ordemMov.toggle("data")}>Data{rotuloOrdem(ordemMov.chave === "data", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2"><button type="button" onClick={() => ordemMov.toggle("tipo")}>Tipo{rotuloOrdem(ordemMov.chave === "tipo", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemMov.toggle("cotas")}>Cotas{rotuloOrdem(ordemMov.chave === "cotas", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemMov.toggle("cota")}>Cota{rotuloOrdem(ordemMov.chave === "cota", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemMov.toggle("bruto")}>Bruto{rotuloOrdem(ordemMov.chave === "bruto", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemMov.toggle("ir")}>IR{rotuloOrdem(ordemMov.chave === "ir", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2 text-right"><button type="button" onClick={() => ordemMov.toggle("liq")}>Líquido{rotuloOrdem(ordemMov.chave === "liq", ordemMov.dir)}</button></th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {movsOrd.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={marcados.includes(m.id)}
                        onChange={() => setMarcados((atual) => (atual.includes(m.id) ? atual.filter((id) => id !== m.id) : [...atual, m.id]))}
                      />
                    </td>
                    <td className="px-3 py-2">{formatData(m.data)}</td>
                    <td className="px-3 py-2">{m.tipo}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatQtd(m.cotas)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{m.cota.toLocaleString("pt-BR", { maximumFractionDigits: 6 })}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(m.valorBruto)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(m.ir)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular">{formatBRL(m.valorLiquido)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="mr-3 text-accent"
                        onClick={() => {
                          setEditId(m.id);
                          setEditData(m.data);
                          setEditValor(String(m.valorBruto).replace(".", ","));
                          setEditCotas(String(m.cotas).replace(".", ","));
                          setEditCota(String(m.cota).replace(".", ","));
                          setEditIr(m.ir ? String(m.ir).replace(".", ",") : "");
                        }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="text-loss"
                        onClick={() => {
                          void excluirMovimentoFundo(m.id)
                            .then(async () => {
                              setEditId(0);
                              setMsg("Movimento excluído. A posição do fundo foi recalculada.");
                              await carregar();
                            })
                            .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao excluir"));
                        }}
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editId && movs.some((m) => m.id === editId) ? (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex flex-col gap-1 text-xs text-muted">
                Data
                <input type="date" className={campo} value={editData} onChange={(e) => setEditData(e.target.value)} />
              </label>
              {movs.find((m) => m.id === editId)?.tipo === "Aplicação" ? (
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Valor
                  <CampoValor value={editValor} onChange={setEditValor} />
                </label>
              ) : movs.find((m) => m.id === editId)?.tipo === "Resgate" ? (
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Cotas
                  <CampoValor value={editCotas} onChange={setEditCotas} casas={6} />
                </label>
              ) : null}
              <label className="flex flex-col gap-1 text-xs text-muted">
                Cota do dia
                <CampoValor value={editCota} onChange={setEditCota} casas={6} />
              </label>
              {movs.find((m) => m.id === editId)?.tipo !== "Aplicação" ? (
                <label className="flex flex-col gap-1 text-xs text-muted">
                  IR
                  <CampoValor value={editIr} onChange={setEditIr} />
                </label>
              ) : null}
              <div className="flex items-end gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    setErro(null);
                    void editarMovimentoFundo(editId, {
                      data: editData,
                      valor: editValor,
                      cotas: editCotas,
                      cota: editCota,
                      ir: editIr,
                    })
                      .then(async () => {
                        setEditId(0);
                        setMsg("Movimento atualizado. Cotas, custo e ganho foram recalculados.");
                        await carregar();
                      })
                      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao editar"));
                  }}
                >
                  Salvar
                </Button>
                <Button type="button" variant="secondary" onClick={() => setEditId(0)}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
