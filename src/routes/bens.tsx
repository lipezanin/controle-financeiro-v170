import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { SelectConta } from "@/components/select-conta";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/financeiro/format";
import { cadastrarBem, lancarCustoBem, listarBens, type Bem, type TipoBem } from "@/services/bens-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/bens")({
  component: Pagina,
});

const campo = "mt-1 h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

const TIPOS_IMOVEL = [
  "Parcela Imóvel",
  "Correção e juros",
  "ITBI / Cartório",
  "Corretagem Imóvel",
  "Reforma Imóvel",
  "Imposto Imóvel",
  "Manutenção Imóvel",
  "Doação recebida",
  "Herança",
  "Venda de imóvel",
  "Doação de imóvel",
];

const TIPOS_MOVEL = ["Aquisição", "Parcela", "Acessório", "Venda"];

function Pagina() {
  const [lista, setLista] = useState<Bem[]>([]);
  const [sel, setSel] = useState<string>("");
  const [tipoNovo, setTipoNovo] = useState<TipoBem>("Imóvel");
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [tipoCusto, setTipoCusto] = useState(TIPOS_IMOVEL[0]);
  const [valor, setValor] = useState("");
  const [contaId, setContaId] = useState(0);
  const [obs, setObs] = useState("");
  const [unico, setUnico] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    void listarBens()
      .then((rows) => {
        setLista(rows);
        setSel((atual) => atual || (rows[0] ? chave(rows[0]) : ""));
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler os bens"));
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const atual = lista.find((b) => chave(b) === sel) ?? null;
  const tipos = atual?.tipo === "Móvel" ? TIPOS_MOVEL : TIPOS_IMOVEL;

  useEffect(() => {
    if (!tipos.includes(tipoCusto)) setTipoCusto(tipos[0]);
  }, [tipos, tipoCusto]);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Patrimônio"
        title="Bens"
        description="O imóvel ou o veículo é cadastrado uma vez. Parcela, imposto, taxa, reforma e manutenção entram depois, dentro desse bem. IPTU e manutenção não aumentam o custo de aquisição. IPVA, seguro, combustível e revisão não entram aqui: são despesa."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}

      <form
        className="mb-6 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          void cadastrarBem({ tipo: tipoNovo, nome, descricao })
            .then(() => {
              setMsg(`${tipoNovo} cadastrado. Agora lance os custos dentro dele.`);
              setNome("");
              setDescricao("");
              setSel(`${tipoNovo}:${nome.trim().toUpperCase()}`);
              carregar();
            })
            .catch((err: unknown) => setErro(err instanceof Error ? err.message : "Falha ao cadastrar"));
        }}
      >
        <label className="text-xs text-muted">
          Tipo
          <select className={campo} value={tipoNovo} onChange={(e) => setTipoNovo(e.target.value as TipoBem)}>
            <option>Imóvel</option>
            <option>Móvel</option>
          </select>
        </label>
        <label className="text-xs text-muted">
          Nome do bem
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} required placeholder="Lote 34 ou o carro" />
        </label>
        <label className="text-xs text-muted">
          Descrição
          <input className={campo} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Endereço ou placa" />
        </label>
        <div className="flex items-end">
          <Button type="submit">Cadastrar bem</Button>
        </div>
      </form>

      {!lista.length ? <p className="text-sm text-muted">Nenhum bem cadastrado.</p> : null}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map((b) => (
          <button
            key={chave(b)}
            type="button"
            className={`rounded-[16px] border p-3 text-left ${chave(b) === sel ? "border-accent bg-surface" : "border-border bg-surface"}`}
            onClick={() => setSel(chave(b))}
          >
            <span className="text-[11px] uppercase tracking-[0.12em] text-muted">{b.tipo}</span>
            <p className="font-medium text-fg">{b.nome}</p>
            <p className="text-xs text-muted">
              {b.status} · qtd {b.quantidade} · custo {formatBRL(b.custo)}
            </p>
          </button>
        ))}
      </div>

      {atual ? (
        <form
          className="grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            setErro(null);
            void lancarCustoBem({
              tipoBem: atual.tipo,
              nome: atual.nome,
              bemId: atual.id,
              data,
              tipo: tipoCusto,
              valor: parseNumeroBR(valor),
              contaId: contaId || undefined,
              descricao: obs,
              unicoBem: unico,
            })
              .then(() => {
                setMsg("Custo lançado neste bem. A quantidade continua 1 até a venda.");
                setValor("");
                setObs("");
                carregar();
              })
              .catch((err: unknown) => setErro(err instanceof Error ? err.message : "Falha ao lançar"));
          }}
        >
          <p className="text-sm text-fg lg:col-span-3">
            Lançamento em <span className="font-medium">{atual.nome}</span>
          </p>
          <label className="text-xs text-muted">
            Data
            <input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} required />
          </label>
          <label className="text-xs text-muted">
            Tipo do custo
            <select className={campo} value={tipoCusto} onChange={(e) => setTipoCusto(e.target.value)}>
              {tipos.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-muted">
            Valor
            <CampoValor value={valor} onChange={setValor} />
          </label>
          <label className="text-xs text-muted">
            Conta
            <SelectConta value={contaId} onChange={(id) => setContaId(id)} />
          </label>
          <label className="text-xs text-muted sm:col-span-2">
            Observação
            <input className={campo} value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          {atual.tipo === "Móvel" && tipoCusto === "Venda" ? (
            <label className="flex items-center gap-2 text-sm text-fg lg:col-span-3">
              <input type="checkbox" checked={unico} onChange={(e) => setUnico(e.target.checked)} />
              Único bem alienado no mês e valor até R$ 35 mil
            </label>
          ) : null}
          <div className="lg:col-span-3">
            <Button type="submit">Lançar neste bem</Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function chave(b: Bem): string {
  return `${b.tipo}:${b.nome.toUpperCase()}`;
}
