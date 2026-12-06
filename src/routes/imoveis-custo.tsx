import { createFileRoute } from "@tanstack/react-router";
import { TelaImoveis } from "./imoveis";
export const Route = createFileRoute("/imoveis-custo")({ component: () => <TelaImoveis aba="custo" /> });
