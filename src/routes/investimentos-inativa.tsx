import { createFileRoute } from "@tanstack/react-router";
import { TelaInvestimentos } from "./investimentos";
export const Route = createFileRoute("/investimentos-inativa")({ component: () => <TelaInvestimentos abaInicial="inativa" /> });
