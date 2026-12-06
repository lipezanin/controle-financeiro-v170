import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { listarContas, transferirEntreContas, type Conta } from "@/services/contas-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/transferencia")({
  component: Pagina,
});

const campo = "mt-1 h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

function Pagina() {
  const [contas, setContas] = useState<Conta[]>([]);
  const [de, setDe] = useState(0);
  const [para, setPara] = useState(0);
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [valor, setValor] = useState("");
  const [entra, setEntra] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void listarContas().then((lista) => setContas(lista.filter((c) => c.status === "ativa")));
  }, []);

  const origem = contas.find((c) => c.id === de);
  const destino = contas.find((c) => c.id === para);
  const moedasDiferentes = Boolean(origem && destino && origem.moeda !== destino.moeda);

  return (
    <div className="mx-auto max-w-3xl">
      <SectionTitle
        kicker="Lançamentos"
        title="Transferência"
        description="O valor sai de uma conta e entra em outra. Inclui bancos, corretoras e o caixa físico. Se a moeda mudar, informe os dois valores."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}
      <form
        className="grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          setMsg(null);
          void transferirEntreContas({
            data,
            origemId: de,
            destinoId: para,
            valor: parseNumeroBR(valor),
            valorDestino: parseNumeroBR(entra || valor),
          })
            .then(() => {
              setMsg("Transferência lançada. O saldo das duas contas já considera este valor.");
              setValor("");
              setEntra("");
            })
            .catch((err: unknown) => setErro(err instanceof Error ? err.message : "Falha na transferência"));
        }}
      >
        <label className="text-xs text-muted">
          Data
          <input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} required />
        </label>
        <div />
        <label className="text-xs text-muted">
          Sai de
          <select className={campo} value={de} onChange={(e) => setDe(Number(e.target.value))} required>
            <option value={0}>Conta</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.apelido} · {c.moeda}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Entra em
          <select className={campo} value={para} onChange={(e) => setPara(Number(e.target.value))} required>
            <option value={0}>Conta</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.apelido} · {c.moeda}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Valor que sai {origem ? `(${origem.moeda})` : ""}
          <CampoValor value={valor} onChange={setValor} />
        </label>
        <label className="text-xs text-muted">
          Valor que entra {destino ? `(${destino.moeda})` : ""}
          <CampoValor value={moedasDiferentes ? entra : entra || valor} onChange={setEntra} />
        </label>
        <div className="sm:col-span-2">
          <Button type="submit">Transferir</Button>
        </div>
      </form>
    </div>
  );
}
