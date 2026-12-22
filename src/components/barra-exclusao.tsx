import { useState } from "react";
import { Button } from "@/components/ui/button";
import { pausarSync, retomarSync } from "@/services/sync-service";

export function BarraExclusao({
  selecionados,
  onExcluirSelecionados,
  onExcluirTodos,
}: {
  selecionados: number;
  onExcluirSelecionados: () => Promise<void> | void;
  onExcluirTodos: () => Promise<void> | void;
}) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  return (
    <div className="mb-3 flex flex-wrap items-end gap-2">
      <Button type="button" size="sm" variant="secondary" disabled={!selecionados} onClick={() => void onExcluirSelecionados()}>
        Excluir selecionados ({selecionados})
      </Button>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Apagar tabela (digite EXCLUIR)
        <input
          className="h-8 w-44 rounded-md border border-input-border bg-input px-2 text-sm text-fg"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => {
          if (texto !== "EXCLUIR") {
            setErro("Digite EXCLUIR para apagar a tabela inteira.");
            return;
          }
          setErro(null);
          setTexto("");
          pausarSync();
          void Promise.resolve(onExcluirTodos()).finally(() => retomarSync());
        }}
      >
        Excluir todos
      </Button>
      {erro ? <p className="w-full text-xs text-loss">{erro}</p> : null}
    </div>
  );
}
