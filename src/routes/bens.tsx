import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/financeiro/format";
import { cadastrarBem, listarBens, type Bem, type TipoBem } from "@/services/bens-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/bens")({
  component: Pagina,
});

const campo = "mt-1 h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

function Pagina() {
  const [lista, setLista] = useState<Bem[]>([]);
  const [tipoNovo, setTipoNovo] = useState<TipoBem>("Imóvel");
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    void listarBens()
      .then(setLista)
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler os bens"));
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Bens"
        title="Cadastro do bem"
        description="O bem nasce aqui, uma vez. Imóvel, veículo e empresa ficam em telas separadas para os custos. O valor do contrato social é o bem da empresa. IPTU, manutenção, IPVA e combustível não entram neste cadastro."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}

      <form
        className="mb-6 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          void cadastrarBem({
            tipo: tipoNovo,
            nome,
            descricao,
            valor: tipoNovo === "Empresa" ? parseNumeroBR(valor) : undefined,
          })
            .then(() => {
              setMsg(`${tipoNovo} cadastrado.`);
              setNome("");
              setDescricao("");
              setValor("");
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
            <option>Empresa</option>
          </select>
        </label>
        <label className="text-xs text-muted">
          Nome
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} required placeholder="Lote 34, o carro ou a empresa" />
        </label>
        <label className="text-xs text-muted">
          {tipoNovo === "Empresa" ? "CNPJ" : "Descrição"}
          <input className={campo} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={tipoNovo === "Empresa" ? "00.000.000/0001-00" : "Endereço ou placa"} />
        </label>
        {tipoNovo === "Empresa" ? (
          <label className="text-xs text-muted">
            Contrato social
            <CampoValor value={valor} onChange={setValor} />
          </label>
        ) : (
          <div className="flex items-end">
            <Button type="submit">Cadastrar bem</Button>
          </div>
        )}
        {tipoNovo === "Empresa" ? (
          <div className="flex items-end lg:col-span-4">
            <Button type="submit">Cadastrar empresa</Button>
          </div>
        ) : null}
      </form>

      {!lista.length ? <p className="text-sm text-muted">Nenhum bem cadastrado.</p> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map((b) => (
          <div key={`${b.tipo}:${b.id}:${b.nome}`} className="rounded-[16px] border border-border bg-surface p-3">
            <span className="text-[11px] uppercase tracking-[0.12em] text-muted">{b.tipo}</span>
            <p className="font-medium text-fg">{b.nome}</p>
            <p className="text-xs text-muted">
              {b.descricao ? `${b.descricao} · ` : ""}
              {b.status} · {b.tipo === "Empresa" ? `contrato ${formatBRL(b.valor)}` : `custo ${formatBRL(b.custo)}`}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
