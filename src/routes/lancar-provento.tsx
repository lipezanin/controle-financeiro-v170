import { createFileRoute } from "@tanstack/react-router";
import { TelaLancamento } from "./lancamentos";
export const Route = createFileRoute("/lancar-provento")({ component: () => <TelaLancamento tipo="extrato_corretora" /> });
