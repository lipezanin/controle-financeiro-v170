import { createFileRoute } from "@tanstack/react-router";
import { TelaIrpf } from "./irpf";
export const Route = createFileRoute("/irpf-fiscal")({ component: () => <TelaIrpf tela="fiscal" /> });
