# Roteiro de demonstração (seção 11)

Automático: `pnpm demo` (gera telas, PDF e relatório em `apps/web/test-results/demonstracao/`).
Manual, com `pnpm dev` rodando e o seed aplicado:

1. Entre com `nutri@porcao.dev` / `porcao123`. Pacientes › Novo paciente: preencha os 5 campos (cole CPF e celular com ou sem máscara).
   Na Anamnese, preencha os 9 itens (ex.: intolerância "lactose"). Em Avaliação física: 80 kg, 180 cm, 7 dobras → % de gordura com a equação mostrada.
2. Metas: meta manual 2.000 kcal; Proteínas em g/kg = 2 → 160 g/dia · 640 kcal · 32 %. Salvar meta.
3. Biblioteca: crie café (pão francês 1 unidade + produto "Cadastrar pelo rótulo" + banana), almoço A (arroz 100, feijão 80, frango 120),
   duplique como almoço B mudando arroz 150 e frango 180, lanche e jantar. O cartão mostra kcal/macros e as diferenças A × B.
4. Paciente › Planos › Montar nova dieta. Com o Café selecionado, clique "Adicionar" no café; o destino passa sozinho para o Almoço; adicione A, lanche e jantar.
5. Observe o Resumo (Meta × Total × Falta/excede) após cada escolha. Selecione o Almoço e clique "Trocar refeição" no almoço B: total novo = anterior − A + B.
6. Mude o arroz do almoço para 120 g no próprio plano. A refeição fica "ajustada para este paciente"; a biblioteca continua com 150 g.
7. Selecione o Jantar e "Oferecer alternativa": o total não muda. "Simular no total" mostra o efeito sem somar as duas.
8. Publicar › Confirmar. Em Cadastro e acesso › Convidar paciente, abra o link, crie a senha e entre como paciente: confira o Plano e "Baixar PDF".
9. No app do paciente, Diário: escolha "Almoço", escreva, anexe foto e envie. No painel, Paciente › Diário › Responder. Republique a dieta (v2): o registro continua "dieta v1".
10. Na Biblioteca, edite o almoço B (ex.: frango 250 g). A dieta publicada continua com 180 g e os mesmos totais.
