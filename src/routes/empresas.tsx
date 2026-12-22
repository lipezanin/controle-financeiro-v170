import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CampoValor } from "@/components/campo-valor";
import { SectionTitle } from "@/components/section-title";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/financeiro/format";
import { executar, getDb, salvarDb } from "@/lib/financeiro/db";
import { cadastrarBem, listarBens, type Bem } from "@/services/bens-service";
import { parseNumeroBR } from "@/utils/numeros-br";

export const Route = createFileRoute("/empresas")({
  component: Pagina,
});

const campo = "mt-1 h-10 w-full rounded-md border border-input-border bg-input px-2 text-sm text-fg";

function Pagina() {
  const [lista, setLista] = useState<Bem[]>([]);
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    void listarBens()
      .then((rows) => setLista(rows.filter((b) => b.tipo === "Empresa")))
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Falha ao ler as empresas"));
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <div className="mx-auto max-w-6xl">
      <SectionTitle
        kicker="Bens"
        title="Empresas"
        description="A empresa é um bem. O valor é o do contrato social. O CNPJ identifica o cadastro. Custos do dia a dia da empresa não entram aqui."
      />
      {erro ? <p className="mb-3 text-sm text-loss">{erro}</p> : null}
      {msg ? <p className="mb-3 text-sm text-gain">{msg}</p> : null}
      <form
        className="mb-6 grid grid-cols-1 gap-3 rounded-[16px] border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          void cadastrarBem({ tipo: "Empresa", nome, descricao: cnpj, valor: parseNumeroBR(valor) })
            .then(() => {
              setMsg("Empresa cadastrada.");
              setNome("");
              setCnpj("");
              setValor("");
              carregar();
            })
            .catch((err: unknown) => setErro(err instanceof Error ? err.message : "Falha ao cadastrar"));
        }}
      >
        <label className="text-xs text-muted">
          Empresa
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <label className="text-xs text-muted">
          CNPJ
          <input className={campo} value={cnpj} onChange={(e) => setCnpj(e.target.value)} />
        </label>
        <label className="text-xs text-muted">
          Contrato social
          <CampoValor value={valor} onChange={setValor} />
        </label>
        <div className="flex items-end">
          <Button type="submit">Cadastrar</Button>
        </div>
      </form>
      <div className="overflow-x-auto rounded-[16px] border border-border">
        <table className="zebra min-w-[640px] w-full border-collapse text-left text-xs">
          <thead>
            <tr className="bg-surface-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              <th className="px-3 py-2">Empresa</th>
              <th className="px-3 py-2">CNPJ</th>
              <th className="px-3 py-2 text-right">Contrato social</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((b) => (
              <Linha key={b.id} bem={b} onOk={carregar} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Linha({ bem, onOk }: { bem: Bem; onOk: () => void }) {
  const [valor, setValor] = useState(bem.valor ? bem.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "");
  const [cnpj, setCnpj] = useState(bem.descricao);

  async function gravar() {
    const db = await getDb();
    executar(
      db,
      `UPDATE bens SET descricao = ?, valor = ?, sync_status = 'pending', updated_at = ? WHERE id = ?`,
      [cnpj.trim(), parseNumeroBR(valor), new Date().toISOString(), bem.id],
    );
    await salvarDb();
    onOk();
  }

  return (
    <tr>
      <td className="px-3 py-2 font-medium">{bem.nome}</td>
      <td className="px-3 py-2">
        <input className="h-8 w-44 rounded-md border border-input-border bg-input px-2 text-xs" value={cnpj} onChange={(e) => setCnpj(e.target.value)} />
      </td>
      <td className="px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-2">
          <span className="font-mono tabular">{formatBRL(bem.valor)}</span>
          <CampoValor value={valor} onChange={setValor} />
          <Button type="button" size="sm" variant="secondary" onClick={() => void gravar()}>
            Gravar
          </Button>
        </div>
      </td>
    </tr>
  );
}
