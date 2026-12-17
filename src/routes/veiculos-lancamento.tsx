import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { SelectCadastro } from "@/components/select-cadastro";
import { SelectConta } from "@/components/select-conta";
import { Button } from "@/components/ui/button";
import { lancarVeiculo, listarVeiculos } from "@/services/veiculo-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/veiculos-lancamento")({
  component: Pagina,
});

const campo = "mt-1 h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

function Pagina() {
  const [nomes, setNomes] = useState<string[]>([]);
  const [nome, setNome] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [tipo, setTipo] = useState<"Aquisição" | "Parcela" | "Acessório" | "Venda">("Aquisição");
  const [valor, setValor] = useState("");
  const [divida, setDivida] = useState("");
  const [classif, setClassif] = useState("");
  const [unico, setUnico] = useState(false);
  const [contaId, setContaId] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void listarVeiculos().then((lista) => setNomes(lista.map((v) => v.nome)));
  }, [msg]);

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Veículos"
        title="Lançamento"
        description="Aquisição, parcela e acessório que valoriza somam no custo. A venda apura o ganho. IPVA, seguro, combustível e revisão não se lançam nesta tela."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}
      <form
        className="grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          void lancarVeiculo({
            nome,
            data,
            tipo,
            valor: parseNumeroBR(valor),
            divida: tipo === "Aquisição" ? parseNumeroBR(divida) : undefined,
            unicoBem: unico,
            classif,
            contaId: contaId || undefined,
          })
            .then(() => {
              setMsg("Lançamento gravado. A quantidade do veículo continua 1 até a venda.");
              setValor("");
            })
            .catch((err: unknown) => setErro(err instanceof Error ? err.message : "Falha"));
        }}
      >
        <label className="text-xs text-muted sm:col-span-2">
          Veículo
          <select className={campo} value={nome} onChange={(e) => setNome(e.target.value)} required>
            <option value="">{nomes.length ? "Selecionar…" : "Cadastre o veículo em Bens"}</option>
            {nomes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Data
          <input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} required />
        </label>
        <label className="text-xs text-muted">
          Tipo
          <select className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option>Aquisição</option>
            <option>Parcela</option>
            <option>Acessório</option>
            <option>Venda</option>
          </select>
        </label>
        <label className="text-xs text-muted">
          Valor
          <CampoValor value={valor} onChange={setValor} />
        </label>
        <label className="text-xs text-muted sm:col-span-2">
          Conta
          <SelectConta value={contaId} onChange={(id) => setContaId(id)} />
        </label>
        {tipo === "Aquisição" ? (
          <label className="text-xs text-muted">
            Saldo devedor do financiamento
            <CampoValor value={divida} onChange={setDivida} />
          </label>
        ) : null}
        {tipo === "Venda" ? (
          <>
            <label className="text-xs text-muted">
              Classificação no IRPFM
              <SelectCadastro sessao="classificacao_irpfm" value={classif} onChange={setClassif} className={campo} />
            </label>
            <label className="flex items-center gap-2 text-sm text-fg sm:col-span-2">
              <input type="checkbox" checked={unico} onChange={(e) => setUnico(e.target.checked)} />
              Único bem alienado no mês e valor até R$ 35 mil
            </label>
          </>
        ) : null}
        <div className="sm:col-span-2">
          <Button type="submit">Lançar</Button>
        </div>
      </form>
    </div>
  );
}
