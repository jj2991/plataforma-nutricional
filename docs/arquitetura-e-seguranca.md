# Arquitetura, segurança e privacidade

## Entidades (packages/db/src/schema.ts)

Alimento (`foods`) e fonte (`food_sources`) · receita (`recipes`) · refeição salva (`meal_templates`) ·
versão de refeição imutável (`meal_template_versions`) · item com quantidade (`MealItem`, dentro das versões e do plano) ·
dia alimentar (`DayPlan`) · plano do paciente (`diet_plans`, com rascunho) · versão publicada imutável (`plan_versions`) ·
avaliação (`assessments`, `photos`) · diário (`diary_entries`, `diary_comments`) · anamnese versionada, prontuário,
metas, agenda, mensagens, questionários, financeiro, auditoria.

## Garantias do fluxo de dieta

- Inserir uma refeição da biblioteca **copia** a composição daquela versão. Editar a biblioteca cria nova versão.
- Publicar grava documento + totais numa versão imutável. Edições posteriores no rascunho não afetam o que o paciente vê.
- Proteção contra publicação duplicada: `idempotencyKey` único por plano + verificação da revisão do rascunho.
- Rascunho salvo automaticamente (800 ms após cada mudança) com controle de concorrência (revisão; 409 se outra janela salvou).
  Cópia local no navegador permite recuperar após queda de conexão/fechamento.
- Diário guarda o id da versão vigente na data do registro.

## Segurança

- Permissões no servidor (`services/context.ts`): nutricionista só acessa seus pacientes; paciente só os próprios dados
  compartilhados; secretária acessa cadastro, agenda e (se autorizado) financeiro, nunca dados clínicos.
- Sessões por token aleatório (hash SHA-256 no banco), cookie httpOnly (web) ou Bearer (app). Senhas com scrypt.
- CPF criptografado (AES-256-GCM) + HMAC para detectar duplicidade; exibido mascarado; mostrar completo fica auditado.
- Arquivos (fotos, anexos) em armazenamento privado fora da pasta pública, entregues só por link assinado com validade de 5 minutos
  após checagem de permissão. Em produção, troque o disco local por bucket privado (S3/GCS) mantendo `services/storage.ts`.
- Auditoria (`audit_log`) de criação, publicação, exportação, visualização de CPF, fotos e anonimização.
- Exportação completa dos dados do paciente (JSON) e anonimização; retenção configurável (`nutritionist_settings.retention_years`).
- Dados de desenvolvimento são fictícios (`packages/db/src/seed.ts`).
- Backups: use `pg_dump` agendado + cópia do bucket de arquivos (não incluído no código).
