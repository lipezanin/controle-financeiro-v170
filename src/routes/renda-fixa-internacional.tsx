import { createFileRoute } from "@tanstack/react-router";
import { TelaRendaFixa } from "./renda-fixa";
export const Route = createFileRoute("/renda-fixa-internacional")({ component: () => <TelaRendaFixa aba="internacional" /> });
