# Porção — plataforma de atendimento nutricional

Painel do nutricionista (web), aplicativo do paciente (web e Expo/React Native), banco PostgreSQL,
motor de cálculo compartilhado e testes. Referência de funcionalidades: Dietbox. O fluxo de montagem
de dieta segue o que o nutricionista relatou: **biblioteca de refeições prontas → escolher na consulta → o sistema soma tudo**.

## Estrutura

```
packages/core   Motor de cálculo e regras (TypeScript puro, usado no web e no app)
packages/db     Esquema PostgreSQL (Drizzle), migrações, importação TACO, seed e serviços com permissões
apps/web        Next.js: painel profissional, app do paciente (web), API /api/v1, PDF
apps/mobile     Expo: app do paciente (iOS/Android) usando a mesma API
data/           TACO 4ª ed. + medidas caseiras POF/IBGE (JSON)
docs/           Paridade com o Dietbox, cálculos, fontes de alimentos, segurança, roteiro de demonstração
```

## Como rodar localmente

Requisitos: Node 22+, pnpm 10+, PostgreSQL 14+ e Google Chrome (para os testes de navegador).

```bash
pnpm install
cp .env.example .env            # gere DATA_ENCRYPTION_KEY: openssl rand -base64 32
createdb nutri && createdb nutri_test   # ou ajuste DATABASE_URL
pnpm db:migrate                 # cria as tabelas
pnpm db:seed                    # importa a TACO (597 alimentos) e cria dados FICTÍCIOS
pnpm dev                        # http://localhost:3000
```

Logins: nutricionista entra com o usuário `ronicardoso` (a senha não fica no repositório; para testes, defina `E2E_NUTRI_PASSWORD` no `.env`). Fictícios: `secretaria@porcao.dev` / `porcao123` e o paciente de demonstração `paciente@porcao.dev` / `porcao123` (Lucas Martins, 3 consultas com evolução).
O paciente recebe um link de primeiro acesso em *Paciente › Cadastro e acesso › Convidar paciente*.

### App do paciente (Expo)

```bash
cd apps/mobile
# em app.json, ajuste expo.extra.apiUrl para o IP do computador na rede (ex.: http://192.168.0.10:3000)
pnpm start                      # abra no Expo Go (Android/iOS)
```

## Demonstração online (Vercel + Neon)

1. Na Vercel, importe este repositório e escolha **apps/web** como *Root Directory*.
2. Em *Storage*, crie um banco **Neon** e ligue-o ao projeto (isso cria `DATABASE_URL`).
3. Faça o *Redeploy*. O build aplica as migrações e o seed fictício sozinho (`pnpm db:setup`).

Login do nutricionista: usuário `ronicardoso`. Paciente de demonstração: `paciente@porcao.dev` / `porcao123`. Na demonstração, sem chaves cadastradas,
as chaves de criptografia são derivadas da URL do banco e os anexos ficam em `/tmp` (somem a cada
deploy). Para uso com pacientes reais, cadastre `DATA_ENCRYPTION_KEY`, `FILE_URL_SECRET` próprias e
um armazenamento de arquivos persistente antes de qualquer dado real.

## Testes

```bash
pnpm --filter @porcao/core test     # motor: 30 testes com valores TACO calculados à mão
pnpm --filter @porcao/db test       # serviços com banco real (usa TEST_DATABASE_URL e recria o banco)
pnpm demo                           # demonstração da seção 11 no navegador (servidor e seed ativos)
pnpm --filter @porcao/web e2e       # demonstração + telas, receitas, agenda e permissões
```

A demonstração grava telas, o PDF publicado e um relatório em `apps/web/test-results/demonstracao/`.
Roteiro manual equivalente: [docs/roteiro-demonstracao.md](docs/roteiro-demonstracao.md).

## O que funciona, o que foi testado e o que depende de credencial

| Item | Situação |
|---|---|
| Motor de cálculo, metas, JP7, restrições, lista de compras | Testes unitários (Vitest) |
| Serviços, permissões, versões, publicação idempotente, diário | Testes de integração com PostgreSQL |
| Fluxo completo da seção 11 (painel + app web + PDF) | Teste de ponta a ponta no Chrome (Playwright) |
| App Expo | Compila (typecheck + bundle Android/Hermes). **Não testado em aparelho físico.** |
| TACO 4ª ed. | Dados reais importados (597 alimentos, 204 com medidas caseiras POF/IBGE) |
| TBCA, IBGE (tabela nutricional) | Estrutura pronta; aguardando importação (sem download em lote público da TBCA) |
| FatSecret | Aguardando credencial. Dados do Brasil exigem a edição **Premier** (paga) |
| E-mail, WhatsApp Business, push, Google Agenda, vídeo, Canva | Aguardando credencial; a tela Configurações mostra a situação real |
| Avaliação corporal automatizada por imagem | Não integrada (nenhum fornecedor validado). Fotos e registro manual funcionam |

## Como alterar depois

| Quero mudar… | Onde |
|---|---|
| **Fluxo de montagem da dieta** (as 3 áreas, botões Trocar/Alternativa, desfazer, autosave) | `apps/web/components/DietBuilder.tsx`; operações puras em `packages/core/src/editor.ts` |
| **Biblioteca de refeições** (cartões, busca, diferenças entre versões, duplicar) | `apps/web/components/library.tsx`, `apps/web/app/(painel)/biblioteca/page.tsx`, `packages/core/src/library.ts`, serviço `packages/db/src/services/library.ts` |
| **Cálculos de macros** (g/kg, g/dia, %, 4/4/9, comparação meta × montado) | `packages/core/src/targets.ts`; soma de nutrientes em `packages/core/src/nutrients.ts` e `engine.ts` |
| **Fórmulas por público** (catálogo versionado) | `packages/core/src/energy.ts` (`FORMULAS`); favoritas por público em `nutritionist_settings.favorite_formulas` |
| **Fontes de alimentos** (prioridade, importação, rótulo) | `packages/db/src/import-taco.ts`, `packages/db/src/services/foods.ts`, prioridades em `packages/core/src/items.ts` (`FOOD_SOURCES`) |
| **Sinônimos da busca** | `packages/core/src/text.ts` (`SYNONYMS`) |
| **Alergias/intolerâncias (palavras-chave)** | `packages/core/src/restrictions.ts` (`RESTRICTION_KEYWORDS`) |
| **Identidade visual** | Cores em `apps/web/app/globals.css` (`@theme`); app: `apps/mobile/src/theme.ts`; marca por profissional em `nutritionist_settings` |
| **PDFs** | `apps/web/lib/pdf.ts` |
| **Aplicativo do paciente** | Web: `apps/web/components/PatientApp.tsx`; Expo: `apps/mobile/App.tsx` e `apps/mobile/src/screens.tsx` |
| **Permissões** | `packages/db/src/services/context.ts` (`assertPatientAccess`) e cada serviço |
| **Banco de dados** | `packages/db/src/schema.ts` → `pnpm --filter @porcao/db generate` → `pnpm db:migrate` |
| **Rotas da API** | `apps/web/lib/routes.ts` (tabela única usada pelo web e pelo app) |

## Documentação

- [Paridade com o Dietbox](docs/paridade-dietbox.md)
- [Cálculos, fórmulas e protocolos (fontes e validação)](docs/calculos.md)
- [Fontes de alimentos (licenças e integração)](docs/fontes-de-alimentos.md)
- [Arquitetura, segurança e privacidade](docs/arquitetura-e-seguranca.md)
- [Roteiro de demonstração](docs/roteiro-demonstracao.md)
