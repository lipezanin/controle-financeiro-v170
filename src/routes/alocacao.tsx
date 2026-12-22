import { createFileRoute } from "@tanstack/react-router";
import { PainelAlocacao } from "@/components/painel-alocacao";

export const Route = createFileRoute("/alocacao")({
  component: () => <PainelAlocacao modo="tags" />,
});
