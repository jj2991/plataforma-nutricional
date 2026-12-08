# Cálculos, fórmulas e protocolos

Todos os cálculos usam precisão total (ponto flutuante) e só arredondam na exibição (`packages/core/src/format.ts`).

## Soma de nutrientes (`packages/core/src/nutrients.ts`, `engine.ts`)

- Cada item guarda uma **cópia** dos nutrientes do alimento (por base: 100 g ou porção do rótulo).
- Quantidade em gramas: g direto; ml × densidade (só quando há equivalência); unidade/porção/medida caseira × gramas da medida.
- `valor do item = valor por base × gramas / base`.
- Três estados: número (inclui 0 verdadeiro), **traço** ("Tr" da TACO: soma 0 e sinaliza), **desconhecido** (`null`: não soma e marca o total como parcial `*`).
- Dia = soma das refeições **principais** de cada horário. Alternativas nunca somam; a simulação troca uma pela outra.
- Remover/trocar recalcula do zero a partir dos itens → a contribuição sai exatamente.

## Metas (`packages/core/src/targets.ts`)

- Fatores de Atwater para a distribuição: 4 kcal/g proteína, 4 kcal/g carboidrato, 9 kcal/g lipídio.
- Entrada por macro em g/kg, g/dia ou % da meta energética; as demais formas são derivadas.
- Peso de referência explícito (valor, data da pesagem, descrição).
- Editar um macro não altera os outros; o saldo não alocado é exibido. Redistribuir é ação explícita.
- Comparação: Meta × Total montado × Falta/excede. Percentuais com denominador identificado:
  "% VET montado" = kcal do macro (4/4/9) ÷ kcal totais montadas pela tabela; metas em % usam a meta energética.
- O resumo mostra a kcal da tabela e a kcal por 4/4/9 e sinaliza diferenças > 20 kcal.
- Teste do briefing: 80 kg, 2.000 kcal, 2 g/kg → 160 g/dia, 640 kcal, 32 %.

## Fórmulas de gasto energético (`packages/core/src/energy.ts`)

Catálogo versionado (id + versão): uma meta antiga sempre recalcula igual. A meta manual continua disponível.
GET = TMB × fator do nível de atividade × fator de injúria + atividades físicas. Tudo fica registrado com a meta (tabela `targets`).

| Fórmula | Equação (resumo) | Fonte | Público |
|---|---|---|---|
| Harris & Benedict (1919) | H: 66,473 + 13,7516P + 5,0033A − 6,755I · M: 655,0955 + 9,5634P + 1,8496A − 4,6756I | Harris & Benedict, Carnegie Inst. Publ. 279, 1919 | Adultos |
| Henry & Rees (1991) | (a·P + b) MJ × 239, por faixa: H 18–30 0,056/2,800; 30–60 0,046/3,160 · M 18–30 0,048/2,562; 30–60 0,048/2,448 | Eur J Clin Nutr 1991;45:177-85 | Tropicais, 10–60 a |
| Schofield (1985) | a·P + b por faixa (ex.: H 30–60: 11,472P + 873,1) | Hum Nutr Clin Nutr 1985;39 Suppl 1:5-41 | Todas as idades |
| Mifflin-St Jeor (1990) | 10P + 6,25A − 5I + 5 (H) / − 161 (M) | Am J Clin Nutr 1990;51:241-7 | Adultos 19–78 a |
| Tinsley (MLG) (2018) | 25,9 × MLG + 284 | Appl Physiol Nutr Metab 2019;44:397-406 | Atletas de força/fisiculturismo |
| Tinsley (P) (2018) | 24,8 × P + 10 | idem | idem |
| EER/IOM (2023) | gasto total por categoria (inativo, pouco ativo, ativo, muito ativo); ex.: H inativo 753,07 − 10,83I + 6,50A + 14,10P | National Academies, DRI for Energy, 2023 | Adultos ≥ 19 a |

P = peso (kg), A = altura (cm), I = idade (anos), MLG = massa livre de gordura (kg).
Henry & Rees: os coeficientes de 18–30 anos foram conferidos em fonte publicada; os de 30–60 e 10–18 vêm da tabela original citada em livros-texto. Vale o nutricionista conferir no artigo.

**Níveis de atividade:** Sedentário 1,2 · Pouca 1,375 · Moderada 1,55 · Intensa 1,725 · Muito intensa 1,9. No EER o nível escolhe a categoria da equação (faixas de PAL 1,53 / 1,68 / 1,85).
**Atividades físicas:** (MET − 1) × peso × horas por semana ÷ 7, com METs do Compêndio de Atividades Físicas (Ainsworth 2011; Herrmann 2024).
**Fator de injúria:** Long et al., JPEN 1979 (cirurgia pequena 1,1 a queimadura extensa 2,0).

Validação: valores calculados à mão para cada fórmula em `packages/core/test/energy-protocols.test.ts`.

## Protocolos de dobras cutâneas

O sistema pede só as dobras do protocolo escolhido, conforme o sexo.

| Protocolo | Dobras | Equação | Fonte |
|---|---|---|---|
| 3 dobras: Guedes | H: TR, SI, AB · M: CX, SI, SE | H: DC = 1,17136 − 0,06706·log Σ · M: DC = 1,16650 − 0,07063·log Σ | Guedes, UFSM 1985 |
| 4 dobras: Durnin & Womersley | BI, TR, SE, SI | DC = c − m·log Σ (c e m por sexo e faixa etária) | Br J Nutr 1974;32:77-97 |
| 4 dobras: Faulkner | TR, SE, SI, AB | %G = 0,153·Σ + 5,783 | Faulkner, 1968 |
| 4 dobras: Petroski | H: SE, TR, SI, PM · M: AX, SI, CX, PM | H: DC = 1,10726863 − 0,00081201Σ + 0,00000212Σ² − 0,00041761I · M: DC = 1,19547130 − 0,07513507·log Σ − 0,00041072I | Petroski, UFSM 1995 |
| 7 dobras: Jackson, Pollock & Ward | PT, AX, TR, SE, AB, SI, CX | abaixo | abaixo |

Densidade → % de gordura por Siri (1961). PM = panturrilha medial.

## Jackson–Pollock 7 dobras (`packages/core/src/anthropometry.ts`)

Locais: peitoral, axilar média, tríceps, subescapular, abdominal, suprailíaca, coxa (mm).

- Homens (Jackson & Pollock, Br J Nutr 1978;40:497-504; 18–61 anos):
  `DC = 1,112 − 0,00043499·ΣD + 0,00000055·ΣD² − 0,00028826·idade`
- Mulheres (Jackson, Pollock & Ward, Med Sci Sports Exerc 1980;12:175-81; 18–55 anos):
  `DC = 1,097 − 0,00046971·ΣD + 0,00000056·ΣD² − 0,00012828·idade`
- Conversão Siri (1961): `%G = 495/DC − 450` (Brozek 1963 disponível).
- Populações de origem: amostras norte-americanas da população geral; idade fora da faixa é sinalizada.
- Avaliação sem todas as dobras é salva como **parcial** e lista os campos faltantes.

Validação (calculado à parte, teste automatizado): homem 30 a, ΣD 100 mm → DC 1,0653532 → 14,63 %;
mulher 25 a, ΣD 120 mm → DC 1,0454918 → 23,46 %.

Bioimpedância: registro do aparelho/protocolo e % de gordura informado. A troca de método entre avaliações é sinalizada na tabela de evolução.
