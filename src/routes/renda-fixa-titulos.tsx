import { createFileRoute } from "@tanstack/react-router";
import { TelaRendaFixa } from "./renda-fixa";
export const Route = createFileRoute("/renda-fixa-titulos")({ component: () => <TelaRendaFixa aba="titulos" /> });
