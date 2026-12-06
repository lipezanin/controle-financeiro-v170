import { createFileRoute } from "@tanstack/react-router";
import { TelaInvestimentos } from "./investimentos";
export const Route = createFileRoute("/investimentos-historico")({
  validateSearch: (s: Record<string, unknown>) => ({ ticker: typeof s.ticker === "string" ? s.ticker : "" }),
  component: function Pagina() {
    const { ticker } = Route.useSearch();
    return <TelaInvestimentos abaInicial="historico" tickerInicial={ticker} />;
  },
});
