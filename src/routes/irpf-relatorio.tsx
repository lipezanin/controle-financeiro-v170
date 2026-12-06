import { createFileRoute } from "@tanstack/react-router";
import { TelaIrpf } from "./irpf";
export const Route = createFileRoute("/irpf-relatorio")({ component: () => <TelaIrpf tela="relatorio" /> });
