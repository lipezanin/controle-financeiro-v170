import { createFileRoute } from "@tanstack/react-router";
import { TelaLancamento } from "./lancamentos";
export const Route = createFileRoute("/lancar-rf-int")({ component: () => <TelaLancamento tipo="rf_int" /> });
