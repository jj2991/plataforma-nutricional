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

Catálogo versionado (id + versão). **Pendente: o nutricionista informará as favoritas por público.** A meta manual funciona desde já.
Registra TMB, fator de atividade, GET, ajuste e meta final prescrita, com os dados usados, junto da consulta (tabela `targets`).

| Fórmula | Fonte | Público |
|---|---|---|
| Mifflin-St Jeor | Mifflin MD et al. Am J Clin Nutr 1990;51:241-7 | Adultos 19–78 a |
| Harris-Benedict | Harris & Benedict, 1918/1919 | Adultos |
| Harris-Benedict revisada | Roza & Shizgal, Am J Clin Nutr 1984;40:168-82 | Adultos |
| Cunningham | Cunningham JJ, Am J Clin Nutr 1980;33:2372-4 | Adultos/atletas (massa magra) |
| Tinsley (MLG e peso) | Tinsley GM et al., Eur J Clin Nutr 2019;73:341-9 | Atletas de força |

Validação: Mifflin, homem 30 a, 80 kg, 180 cm = 1.780 kcal (teste automatizado).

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
