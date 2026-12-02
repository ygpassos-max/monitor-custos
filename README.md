# Monitor de Custos Perecíveis

Ferramenta para negociar o repasse de fornecedores de perecíveis (Bovino, Aves, Suíno e FLV) com base no comportamento do mercado: **CEPEA/ESALQ** para proteínas e ovos e **CEAGESP** para hortifruti, praça São Paulo.

A pergunta central: **o custo pedido subiu mais que o mercado de referência no mesmo período?** Se a banana subiu 5% no atacado, um pedido de 10% gera alerta, com o teto justificado e um argumento pronto para a negociação.

## Como funciona

```
 CEPEA ──┐                         GitHub Actions (todo dia útil, 18h37)
 CEAGESP ├─► pipeline/atualizar.py ─► data/mercado.json ─► GitHub Pages (app)
 Planilha┘   (coleta, valida, junta)                           │
 manual                                                        ▼
                                  Comprador abre o app no navegador
                                  Cotações: digitadas no app ou importadas do Excel
                                  ► ficam só no navegador e nos Excel do SharePoint
```

- **Dados de mercado** (públicos) são coletados sozinhos e ficam no repositório.
- **Cotações da Cencosud** (sigilosas) **nunca vão para o GitHub**. Ficam no navegador de quem usa e nos arquivos Excel que a equipe guarda no SharePoint. Por isso o site não precisa de login: não há nada sigiloso nele.

## Telas

| Tela | Para quê |
|---|---|
| **Mercado** | Último preço, variação em 1 e 4 semanas, posição no ano (mín/máx de 52 semanas), alertas sazonais ("nos últimos 5 anos o boi subiu em 4 de 5 nos próximos 30 dias") e movimentos fora do normal. O gráfico pode comparar a referência com seu custo fechado, já com a defasagem aplicada. |
| **Rodada de cotação** | Grade semanal com os 13 itens. O custo atual vem preenchido com o último fechado. Mostra o repasse, a variação do mercado e o teto enquanto você digita. Aceita colar coluna do Excel. "+ fornecedor" registra quem perdeu. |
| **Negociação** | Matriz com status (acima, alinhado ou abaixo do mercado). Clique numa linha para gerar o argumento em texto para o fornecedor. Exporta para Excel. |
| **Relatório diretoria** | Pedido × mercado × fechado por produto e período, redução obtida sobre o pedido e fechamentos acima do mercado. Imprime em PDF. |
| **Ajustes e dados** | Tolerância do alerta, janela, defasagem por referência, situação do robô, importar/exportar a base de cotações. |

## Regras de cálculo

- **Repasse pedido** = pedido ÷ custo atual − 1.
- **Mercado no período** = variação da referência entre a **última negociação fechada** do mesmo item e bandeira e a data da cotação. Sem negociação anterior, usa os últimos 28 dias (ajustável). As duas datas são recuadas pela **defasagem** (padrão: boi 14 dias, demais 7), que representa o tempo até a variação de São Paulo chegar ao seu custo.
- **Status**: acima do mercado quando o repasse supera o mercado em mais que a tolerância (padrão 2 p.p.).
- **Teto justificado** = custo atual × (1 + variação do mercado).
- **Ganho** = pedido − fechado (R$/kg). O ganho em R$ totais, que exige o volume comprado, fica para a versão 2.
- Boi (R$/@) e ovos (R$/caixa de 30 dúzias) não estão em R$/kg. Por isso o app compara **variações percentuais**, nunca preços absolutos.

## Instalação (uma vez, ~15 minutos)

1. **Crie um repositório novo** no GitHub (ex.: `monitor-custos`) e envie todos os arquivos desta pasta.
   Pelo site: *Add file → Upload files*, arrastando as pastas.
2. **Ative o Pages pelo Actions**: *Settings → Pages → Build and deployment → Source: GitHub Actions*.
3. **Permita o robô gravar**: *Settings → Actions → General → Workflow permissions → Read and write permissions*.
4. **Rode a primeira atualização**: *Actions → Atualizar mercado e publicar → Run workflow* (deixe "desde" vazio). O histórico já vem no repositório: CEPEA desde 2015 (boi, frango e suíno desde antes) e CEAGESP desde agosto de 2022. O robô só completa os dias que faltam.
5. Quando terminar, o endereço do app aparece no job **publicar** (algo como `https://SEU-USUARIO.github.io/monitor-custos/`).
6. Confira em **Ajustes e dados → Robô de coleta** se as fontes estão como `ok`. Se alguma aparecer como `erro`, o log mostra o motivo (veja "Se a coleta falhar").

A partir daí o robô roda sozinho de segunda a sexta. Se alguma fonte falhar, o GitHub manda e-mail para você.

## Rotina semanal do comprador

1. Abre o app → **Rodada de cotação** → escolhe data e bandeira.
2. Digita ou cola o pedido de cada fornecedor e vê na hora se está acima do mercado.
3. Negocia (aba **Negociação** → clica no item → copia o argumento).
4. Preenche o fechado, marca o vencedor e clica em **Salvar rodada**.
5. **Ajustes e dados → Exportar base** e salva o Excel na pasta do SharePoint da equipe.

Para consolidar a equipe: em **Importar Excel/CSV**, selecione de uma vez os arquivos de todos os compradores. Linhas repetidas (mesma data, bandeira, produto e fornecedor) são substituídas, não duplicadas. O modelo de planilha está em `modelos/modelo_cotacoes.xlsx`.

## Fontes testadas (02/12/2026)

| Fonte | O que vem | Histórico | Como o robô busca |
|---|---|---|---|
| **CEPEA/ESALQ** | Boi gordo (R$/@), frango congelado e resfriado, suíno vivo SP e carcaça, ovos Grande SP | Completo (boi desde 1997) | Baixa o Excel da série em `cepea.org.br/br/indicador/series/...` |
| **CEAGESP** | Tomate, batata, cebola, banana, maçã, ovos (por variedade e classe, R$/kg, preço "comum") | Desde 08/2022, boletins seg/qua/sex | Consulta o formulário `ceagesp.gov.br/cotacoes/` dia a dia |
| **HF Brasil** | — | — | **Bloqueado para robôs** (verificação "confirme que é humano" do Cloudflare). Fica só como plano B manual. |

A variedade e a classe usadas como referência (ex.: tomate Carmem 3A) podem ser trocadas no app, na tela de cada referência. A lista de opções fica em `pipeline/config.py`.

## Se a coleta falhar

- O log aparece em **Ajustes e dados → Robô de coleta**, e o GitHub manda e-mail quando uma fonte falha.
- **CEPEA**: se o log disser "resposta não é Excel", o site bloqueou o robô. Baixe a série no site (botão "Série de preços") e coloque o arquivo em `entrada_manual/`.
- **CEAGESP**: o servidor fica lento com muitas consultas seguidas. O robô consulta só os últimos dias, com pausa entre as consultas.
- **Recarregar um período do CEAGESP**: *Run workflow* com "desde" = `AAAA-MM-DD`.

## Pontos de atenção

- **Licença CEPEA**: os dados são CC BY-NC 4.0, e o uso comercial requer autorização do CEPEA. Antes de usar em negociação, confirme com o CEPEA ou com o jurídico/compras se a Cencosud já tem esse acordo.
- **Repositório público**: só contém dados de mercado. Nunca suba cotações ou custos para o repositório. A pasta `entrada_manual/` é só para planilhas CEPEA/HF.
- O GitHub pode atrasar execuções agendadas em alguns minutos.

## Versão 2 (próximos passos)

- Volume comprado no fim do mês, para calcular o ganho em R$ totais no relatório.
- Base de cotações compartilhada automaticamente (Lista do SharePoint com Power Automate, ou Power BI lendo a pasta de Excels).
- Alertas no Teams quando sair um alerta sazonal ou um movimento anormal.
- Referências regionais (Ceasas do Nordeste, RJ e MG) e insumos (milho, soja, câmbio).
