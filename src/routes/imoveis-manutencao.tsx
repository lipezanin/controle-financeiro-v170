import { createFileRoute } from "@tanstack/react-router";
import { TelaImoveis } from "./imoveis";
export const Route = createFileRoute("/imoveis-manutencao")({ component: () => <TelaImoveis aba="manutencao" /> });
