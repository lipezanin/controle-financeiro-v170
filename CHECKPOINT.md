# Checkpoint 2.0.021

Versão carimbada: 2.0.021. Tag: v2.0.021.
Não reabrir o motor de IR. Não refazer o wipe. Não recolocar o radar dentro da carteira.

## Nesta versão

- Primeira abertura da 2.0.021 apaga o SQLite deste aparelho (IndexedDB `controle-financeiro-v2`) e, se houver login, apaga as linhas desse usuário em todas as tabelas do espelho. Marcador: `localStorage cf-base-zerada=2.0.021`. Se a nuvem falhar, `cf-nuvem-a-zerar=1` e o sync não puxa de volta até o DELETE passar.
- Radar → aba Monitoramento: cadastra ticker, preço alvo de compra e preço alvo de gain. Gráfico 1D, 30D, 6M, 1A e 5A via Yahoo. Tabela local: `alvos_preco.monitorar`.

## Motor de IR — já estava na 2.0.020

Regras em `src/lib/financeiro/regras-ir.ts`. Cálculo em `src/services/irpf-service.ts`.
IRPFM só a partir de 2026-01-01. Exterior 15% na declaração desde 2024-01-01. Crédito do imposto pago fora limitado a 15% do mesmo rendimento. Quatro números na tela. Imóvel e veículo fora do IRPFM. IPTU e manutenção fora do custo do bem.

## Layout já feito antes

- Barra de excluir em bolsa, imóveis, caixa, conferência, câmbio, fundos, renda fixa e veículos.
- Radar da carteira em três colunas: Comprar, Vender, Manter.

## Próxima versão

2.0.022, só se houver pedido novo. O wipe não se repete.
