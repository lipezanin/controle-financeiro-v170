import { createFileRoute } from "@tanstack/react-router";
import { TelaLancamento } from "./lancamentos";
export const Route = createFileRoute("/lancar-caixa")({ component: () => <TelaLancamento tipo="caixa" /> });
