# Checkpoint 2.0.020

Versão carimbada: 2.0.020. Tag a publicar: v2.0.020.
Não reabrir o motor de IR para reler. Só continuar a partir daqui.

## Motor de IR — feito

Arquivo das regras puras: `src/lib/financeiro/regras-ir.ts`.
O cálculo está em `src/services/irpf-service.ts`.

- IRPFM só com data >= 2026-01-01.
- Exterior financeiro: 15% anual na declaração desde 2024-01-01. Não é carnê-leão e não gera DARF mensal.
- Crédito do imposto pago fora limitado a 15% do mesmo rendimento. Excedente se perde.
- IRPFM do exterior, a partir de 2026, credita os 15% do regime, não os 30% retidos nos EUA.
- PTAX venda no rendimento e PTAX compra no imposto pago fora, quando há valor na moeda original e cotação do dia.
- Quatro números na tela IRPF: imposto gerado, créditos, DARF do ano, a pagar na declaração.
- O mês a mês do IRPFM está rotulado como projeção. O teto de distribuição está rotulado como planejamento.
- Ganho de capital de imóvel e veículo: faixas de 15% a 22,5% sobre o ganho do mês. Fora do IRPFM.
- Isenção de R$ 35 mil só se foi o único bem alienado no mês.
- FR1 (Lei 7.713/1988) para aquisição até 1988. FR2 (1/1,006^meses) para aquisição até 1995.
- Custo do imóvel na declaração: parcela, correção, ITBI, cartório, corretagem, reforma, doação e herança. IPTU e manutenção ficam só no dinheiro que saiu (`SQL_COMPRAS` vs `SQL_CUSTO_BEM`).
- Cestas: ações (isenção de R$ 20 mil), day trade 20%, FII 20%, Fiagro 20%, BDR, ETF, ETF de renda fixa, opções, ouro e termo a 15% sem a isenção de R$ 20 mil.
- Crédito do DARF da bolsa no IRPFM é o imposto devido, não só o que foi marcado como pago.
- Dividendo brasileiro acima de R$ 50 mil no mês, na mesma empresa, a partir de 2026: crédito de 10% sobre o excedente.
- Aluguel de imóvel: carnê-leão no mês e, a partir de 2026, entra no IRPFM.
- VGBL: se a descrição tiver `principal 1.234,56`, só o rendimento entra.
- Fundo com nome de incentivado, Lei 12.431 ou infraestrutura fica fora do IRPFM.
- Art. 16-B só reduz se a configuração `aliq_efetiva_pj` estiver preenchida.
- Variação de moeda em espécie: isenta até US$ 5 mil no ano. Acima disso, ganho de capital, fora do IRPFM.
- Aportes e resgates do motor respeitam o ano da tela.
- Prazo do DARF: último dia útil do mês seguinte (sábado e domingo voltam para sexta).

## Layout — feito

- `src/components/barra-exclusao.tsx` em: transações de bolsa, transações de imóveis, caixa, conferências, câmbio, fundos, renda fixa e veículos.
- Radar saiu da carteira. Submenu Investimentos → Radar de ativos (`/investimentos-radar`), em três colunas: Comprar, Vender, Manter, agrupadas pela categoria.

## Não fazer de novo

- Não recalcular o que já está no motor.
- Não recolocar a tabela "Orientação pelo fechamento" dentro da carteira.
- A próxima versão, se houver, é 2.0.021.
