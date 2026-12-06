import { createFileRoute } from "@tanstack/react-router";
import { TelaTransacoes } from "./transacoes";
export const Route = createFileRoute("/imoveis-transacoes")({ component: () => <TelaTransacoes livro="imoveis" /> });
