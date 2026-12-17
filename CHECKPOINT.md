# CHECKPOINT 2026-12-17 — v2.0.025

Versão publicada nesta etapa: 2.0.025. Tag: v2.0.025.
Não alterar `zerar-base`. Não reativar a importação automática da planilha. Não repetir o wipe da 2.0.021.

## Feito na 2.0.025

- Menu Bens: o imóvel ou o veículo nasce no cadastro. Custo, imposto, taxa, reforma e manutenção entram depois, no bem já escolhido. Não há mais nome livre na operação.
- IPTU e manutenção do imóvel não aumentam o custo de aquisição usado no ganho de capital.
- IPVA, seguro, combustível e revisão continuam fora do veículo. São despesa.
- Parcela, ITBI, corretagem, reforma, juros, imposto e manutenção do imóvel debitam a conta escolhida. Venda de imóvel credita. Aquisição, parcela, acessório e venda do veículo também movem a conta.
- Preço atual de todos os ativos do radar, não só do selecionado.
- Cabeçalho ordenável nas tabelas que ainda estavam fixas: contas, fundos, IR bens, prejuízos, veículos, câmbio, alocação e DARF.
- Atualização parcial: se a release tiver o zip delta, o app troca os arquivos e recarrega sem o instalador. Sem o zip, segue o instalador completo.
- O workflow da release anexa o zip delta quando ele existir.

## Fora desta versão, de propósito

- Dividendos automáticos por evento corporativo.
- Conciliação bancária de extrato.
- Tabela `bens` no Supabase. O nome do imóvel viaja na transação, que já sincroniza. O cadastro sem nenhum lançamento fica só neste Windows.

## Checkpoint 2.0.021

Versão carimbada: 2.0.021. Tag: v2.0.021.
Não reabrir o motor de IR. Não refazer o wipe. Não recolocar o radar dentro da carteira.

### Nesta versão

- Primeira abertura da 2.0.021 apaga o SQLite deste aparelho (IndexedDB `controle-financeiro-v2`) e, se houver login, apaga as linhas desse usuário em todas as tabelas do espelho. Marcador: `localStorage cf-base-zerada=2.0.021`. Se a nuvem falhar, `cf-nuvem-a-zerar=1` e o sync não puxa de volta até o DELETE passar.
- Radar → aba Monitoramento: cadastra ticker, preço alvo de compra e preço alvo de gain. Gráfico 1D, 30D, 6M, 1A e 5A via Yahoo. Tabela local: `alvos_preco.monitorar`.

### Motor de IR — já estava na 2.0.020

Regras em `src/lib/financeiro/regras-ir.ts`. Cálculo em `src/services/irpf-service.ts`.
IRPFM só a partir de 2026-01-01. Exterior 15% na declaração desde 2024-01-01. Crédito do imposto pago fora limitado a 15% do mesmo rendimento. Quatro números na tela. Imóvel e veículo fora do IRPFM. IPTU e manutenção fora do custo do bem.

### Layout já feito antes

- Barra de excluir em bolsa, imóveis, caixa, conferência, câmbio, fundos, renda fixa e veículos.
- Radar da carteira em três colunas: Comprar, Vender, Manter.
