# Paridade com o Dietbox

Fontes consultadas em 08/12/2026: [dietbox.me](https://dietbox.me/pt-BR/) (página só com metadados),
[Explorando o Dietbox](https://ajuda.dietbox.me/explorando-o-dietbox) (índice da Central de Ajuda),
[App para pacientes](https://ajuda.dietbox.me/como-funciona-o-app-dietbox-para-pacientes) (só vídeo, sem lista de recursos),
[Plano Premium](https://ajuda.dietbox.me/plano-premium) (WhatsSync, Google Agenda, DB 360).
As páginas públicas descrevem pouco a navegação; prints e vídeos do Dietbox vão refinar a fidelidade.
**Para a montagem da dieta vale o fluxo do nutricionista (biblioteca de refeições prontas), não o do Dietbox.**

Legenda: ✅ implementado · 🟡 parcial · ⏳ depende de credencial/fornecedor · ⬜ não iniciado.
Testes: **U** = unitário (`packages/core/test`), **I** = integração com banco (`packages/db/test`), **E** = navegador (`apps/web/e2e`).

| Recurso | Fonte Dietbox | Tela no Porção | Situação | Teste |
|---|---|---|---|---|
| Cadastro de pacientes | Primeiros passos | Pacientes › Novo paciente | ✅ 5 campos em destaque, validação, colar com/sem máscara, CPF protegido | U, I, E passo 1 |
| Anamnese | Primeiros passos | Paciente › Anamnese | ✅ roteiro de 9 itens, histórico de revisões | E passo 1 |
| Anamnese por IA / voz | Primeiros passos | — | ⬜ (exige autorização, transcrição e revisão; não iniciado) | — |
| Plano alimentar | Primeiros passos | Paciente › Planos › Montar dieta | ✅ biblioteca + dia + resumo; trocar, alternativa, desfazer, autosave, publicar | U, I, E passos 3–10 |
| Gasto energético | Primeiros passos | Paciente › Metas | ✅ meta manual; catálogo de fórmulas versionado. Favoritas por público **pendentes do nutricionista** | U, E passo 2 |
| Avaliação antropométrica | Primeiros passos | Paciente › Avaliação física | ✅ peso, altura, circunferências D/E com ponto anatômico, JP7, bioimpedância, parcial | U, E passo 1 |
| Fotos de evolução | — (briefing) | Paciente › Avaliação física › Fotos | ✅ posição, data, autorização, comparação da mesma posição | manual |
| Gráficos de evolução | Ferramentas | Paciente › Avaliação física › Evolução | 🟡 tabela + gráfico de peso; aviso de troca de método | manual |
| Questionário pré-consulta (QPC) | Primeiros passos / Pacientes | API `/questionnaires` | 🟡 modelos, envio e resposta pela API; telas pendentes | — |
| Questionário de rastreamento metabólico | Pacientes | — | ⬜ | — |
| Recibo de pagamento | Primeiros passos | Financeiro | 🟡 cobranças, pagamentos parciais, estornos e relatório; PDF de recibo pendente | — |
| Recepcionista | Configuração | Login de secretária | ✅ cadastro/agenda; financeiro opcional; sem dados clínicos | E telas |
| Site profissional e agendamento online | Configuração | `/n/<slug>` | 🟡 página pública com CRN, especialidades, locais e serviços; reserva automática pendente | E telas |
| Serviços | Configuração | API `/services` | 🟡 cadastro via API/seed; tela pendente | — |
| Logomarca, cor do software | Configuração | `globals.css`, `nutritionist_settings` | 🟡 estrutura pronta; tela de upload pendente | — |
| Modelos, cor e fonte da impressão do plano | Configuração | `apps/web/lib/pdf.ts` | 🟡 PDF com quantidades aprovadas, opções e orientações; personalização por tela pendente | E passo 8 |
| Valores de referência, exames, protocolos | Configuração | Prontuário (registro "exame") | 🟡 registro livre; valores de referência não implementados | — |
| Agenda | Ferramentas | Agenda (dia/semana/mês) | ✅ consultas, retornos, bloqueios, status, sem dupla reserva | I, E telas |
| Atestado de comparecimento / declarações | Ferramentas | — | ⬜ | — |
| Receitas | Ferramentas | Biblioteca › Nova receita | ✅ ingredientes, rendimento, porção; usadas nas refeições e na lista de compras | U, E telas |
| Equivalentes / busca por equivalentes | Ferramentas | Alimentos › Equivalentes | 🟡 mesmo grupo ±15 % kcal | manual |
| Busca por nutrientes | Vídeos | Alimentos › Filtrar por nutriente | ✅ | I |
| METs, gestantes (Atalah, ganho de peso MS 2022) | Ferramentas | — | ⬜ | — |
| Lâminas, materiais | Ferramentas | tabela `materials` | ⬜ telas não iniciadas | — |
| Casos clínicos de outros nutricionistas | Ferramentas | — | ⬜ fora do escopo atual | — |
| Assistente no plano alimentar (Liah) | Ferramentas / Liah | — | ⬜ previsto: sugestões da própria biblioteca entram como rascunho | — |
| App do paciente | Pacientes | `/paciente` (web) e `apps/mobile` (Expo) | ✅ Hoje, plano, alternativas, diário com foto, água, compras, chat. Expo não testado em aparelho | E passos 8–9 |
| Videoconferência | Pacientes / Premium | Agenda (modalidade online gera sala) | ⏳ falta provedor de vídeo | — |
| WhatsSync (WhatsApp) | Premium | Configurações › Integrações | ⏳ aguardando credencial | — |
| Google Agenda | Premium | Configurações › Integrações | ⏳ aguardando credencial | — |
| DB 360 (avaliação por imagens) | Premium | — | ⏳ sem fornecedor validado; fotos e registro manual funcionam | — |
| Canva | Vídeos | — | ⏳ aguardando acesso autorizado | — |
| Chat | Pacientes | Paciente › Chat; app › Chat | ✅ (atualiza a cada 8 s; anexos pela API) | manual |
| Prontuário / linha do tempo | — (briefing) | Paciente › Prontuário | ✅ notas privadas × compartilhadas, recordatório 24 h, hábitos, exames | I |
| Diário alimentar com comentários | — (briefing) | Paciente › Diário; app › Diário | ✅ ligado à versão da dieta da data | I, E passo 9 |
| Lista de compras | — (briefing) | app › Compras | ✅ uma opção por grupo, receitas expandidas | U |
| Convite, primeiro acesso, recuperação, arquivar/reativar | — (briefing) | Paciente › Cadastro e acesso; `/primeiro-acesso` | ✅ (sem SMTP o link aparece na tela/log) | I, E passo 8 |
| Privacidade: exportação, anonimização, auditoria | — (briefing) | Cadastro e acesso; `audit_log` | ✅ exportação e auditoria; anonimização pela API | I |
