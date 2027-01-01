# CHECKPOINT 2026-12-31 — 2.0.029

Versão publicada nesta etapa: 2.0.029. Tag: v2.0.029.

## Feito agora

- Recebimentos futuros leem a lista pública da B3. Data-com retroativa continua na fila se o pagamento ou o anúncio ainda está pela frente.
- A quantidade é a do fim da data-com, no histórico diário do ativo. O histórico é refeito a cada lançamento.
- Confirmar grava o rendimento na conta, com IR de JCP pela data (15% até 2025, 17,5% em 2026–2027, 20% a partir de 2028) e a retenção de dividendo acima de R$ 50 mil no mês. Amortização não vira rendimento: reduz o custo e credita a conta.
- Anúncio confirmado não volta na próxima leitura da B3.

## Ainda da última lista

- Conciliação do extrato com o que foi lançado.
- Conferência da posição da corretora com a quantidade do aplicativo.
- Evento de bolsa do exterior ainda não entra nessa fila.

## CHECKPOINT 2026-12-25 — 2.0.028


Versão publicada nesta etapa: 2.0.028. Tag: v2.0.028.

## Feito agora

- A nuvem passou a ter contas, câmbio, metas, conferências de caixa, histórico de cotações, índices, renda fixa, catálogo de tickers, cadastros ocultos e as listas `cad_*`.
- Colunas que o aparelho já gravava e a nuvem ignorava (conta, bem, câmbio, dividend yield) agora existem no Supabase.
- Na primeira abertura desta versão, as linhas locais voltam a `pending` e sobem por completo.

## CHECKPOINT 2026-12-22 — 2.0.026


Versão publicada nesta etapa: 2.0.026. Tag: v2.0.026.

## Feito na 2.0.026

- Empresa é bem, com valor do contrato social. Tela própria em Bens → Empresas. O cadastro geral só cria o bem.
- Imóveis, veículos e empresas ficaram sob o menu Bens, cada um na sua tela.
- Conta nasce com instituição em texto livre. O nome novo entra na base.
- Crédito no banco e rendimento usam a mesma tela do provento. O tipo classifica.
- O cofre só recebe por transferência de outra conta. O saldo do caixa soma o saldo inicial da conta Caixa físico.
- Excluir todos grava cada exclusão e só então sincroniza.
- Balanceamento e metas percentuais saíram da carteira e viraram telas próprias.
- Reset, backup e restaurar passaram para Configurações.
- A coluna `valor` de `bens` entra no envio. O SQL está em `supabase/espelho-bens.sql`.

## CHECKPOINT 2026-12-22 — 2.0.027

Versão publicada nesta etapa: 2.0.027. Tag: v2.0.027.

## Feito agora

- A coluna `valor` existe em `public.bens` no Supabase. O contrato social da empresa sobe no espelho.
- Na primeira abertura desta versão, os bens locais voltam a `pending` e são enviados de novo, já com `valor`.

## CHECKPOINT 2026-12-18 — login da porta


A primeira tela usa o mesmo `LoginSupabase` do canto inferior esquerdo: Entrar, Criar e a mesma sessão. Não há segundo formulário. Sem essa sessão, o aplicativo não monta. Sair do espelho volta para a porta.

## CHECKPOINT 2026-12-17 — porta de login + bem na nuvem

Ainda sem tag. O código está no projeto. A tabela `public.bens` já existe no Supabase (projeto hikgutvdbtckxggblpab).

## Feito agora

- Cadastro de imóvel em `bens` grava `sync_status = pending` e entra no espelho. Sem lançamento, o bem sobe. Veículo já subia pela tabela `veiculos`.
- Gatilho local marca alteração de `bens` como pending. Linha antiga com status `local` vira pending na abertura do banco.
- SQL aplicado: `supabase/espelho-bens.sql`. Chave `(user_id, local_id)`. RLS do próprio usuário.
- Tela 1, antes de qualquer dado: logotipo, bem-vindo, usuário (e-mail do Supabase) e senha. Sem sessão desta janela, o aplicativo não monta.
- Login certo abre a tela 2, que é o app atual. Sair do espelho volta para a tela 1.
- Cada abertura do processo pede a senha de novo. Recarregar a mesma janela não pede.

## Fora, de propósito

- Dividendos automáticos por evento corporativo.
- Conciliação bancária de extrato.

## CHECKPOINT anterior — v2.0.025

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