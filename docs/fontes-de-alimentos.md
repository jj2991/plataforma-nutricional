# Fontes de alimentos

Ordem de prioridade na busca: **TACO → TBCA / IBGE → FatSecret → cadastro próprio por rótulo**
(`packages/core/src/items.ts` › `FOOD_SOURCES`; a busca ordena por prioridade em `packages/db/src/services/foods.ts`).

| Fonte | Situação | Formato / acesso | Licença / condições |
|---|---|---|---|
| **TACO 4ª ed.** (NEPA/UNICAMP, 2011) | **Dados reais importados**: 597 alimentos | Publicação em PDF/planilha do NEPA. Usamos os CSV processados do projeto brolesi/taco (MIT para o código), conferidos contra o PDF oficial, via pacote `taco-br-mcp` (MIT) | A publicação permite reprodução citando a fonte |
| Medidas caseiras **POF 2008-2009 (IBGE)** | **Importadas** para 204 alimentos TACO | Tabela de Medidas Referidas (IBGE, 2011) com mapeamento TACO→POF curado pelo `taco-br-mcp` | Reuso com citação da fonte |
| **IBGE** — Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil (POF 2008-2009, 2011) | **Dados reais importados**: 1.971 alimentos e preparações, com macros, fibra, gorduras (sat./mono/poli/trans), açúcares, minerais e vitaminas | Planilhas oficiais (tab01–tab04) convertidas por `scripts/ibge-para-json.py` em `data/ibge-foods.json`; importador `packages/db/src/import-ibge.ts` | Reuso permitido citando a fonte (IBGE) |
| **TBCA** (USP/FoRC) | **Aguardando autorização** | Consulta pelo site tbca.net.br; não há download em lote público | Dados sob CC BY-NC-ND (sem uso comercial nem obras derivadas): só incorporar com autorização escrita da FoRC/USP |
| **FatSecret Platform API** | **Aguardando credencial** | OAuth 2.0, `foods.search`/`food.get` | Dados do Brasil (`region=BR`) só na edição **Premier** (paga). Basic/Premier Free: só EUA e exigem atribuição |
| **Meus alimentos** (cadastro próprio, ex.: pelo rótulo) | Disponível | Alimentos › Alimentos › Meus alimentos (e "Cadastrar em Meus alimentos" ao adicionar alimento): porção, calorias, macros, micronutrientes e medidas caseiras; editar e excluir | Dados do próprio nutricionista |

Regras:
- Resultados mostram nome, marca, preparo, fonte e base de comparação (por 100 g).
- Busca sem acentos, por sinônimos (`packages/core/src/text.ts`), marca e grupo; filtro por nutriente; alimentos equivalentes (mesmo grupo, ±15 % kcal).
- Cru/cozido/drenado vem do nome e do campo `preparation` da TACO.
- Valores: número, "Tr" (traço) ou desconhecido (`null`). O "NA" da TACO (não aplicável) é tratado como desconhecido.
- ml só é aceito quando há densidade: bebidas ≈ 1,0 g/ml e leite ≈ 1,03 g/ml (aproximação documentada em `import-taco.ts`).
- Atualizar a base cria nova revisão do alimento. Dietas e refeições guardam **cópia** dos nutrientes, então nada publicado muda.
- Rótulo: valores por porção do rótulo, medida caseira equivalente, ingredientes e alérgenos (usados na checagem de restrições).

Para importar a TBCA (após autorização): crie um importador no modelo de `import-ibge.ts` com `sourceCode` "TBCA" e atualize `food_sources.status`.
Para ativar o FatSecret: preencha `FATSECRET_CLIENT_ID/SECRET` (edição Premier para o Brasil) e implemente a chamada em `services/foods.ts`, guardando o resultado como alimento local (snapshot) com a origem.
