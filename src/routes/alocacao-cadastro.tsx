import { createFileRoute } from "@tanstack/react-router";
import { PainelAlocacao } from "@/components/painel-alocacao";

export const Route = createFileRoute("/alocacao-cadastro")({
  component: () => <PainelAlocacao modo="cadastro" />,
});
