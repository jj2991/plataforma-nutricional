/**
 * Esquema do banco (PostgreSQL + Drizzle).
 * Entidades distintas: alimento e fonte, receita, refeição salva, versão de refeição,
 * item com quantidade (MealItem, dentro das versões e do plano), dia alimentar (DayPlan),
 * plano do paciente, versão publicada, avaliação e diário.
 *
 * Imutabilidade: meal_template_versions e plan_versions nunca são atualizadas.
 * Itens guardam uma cópia (snapshot) dos nutrientes do alimento, por isso atualizar a
 * base de alimentos ou a biblioteca não altera dietas já prescritas/publicadas.
 */
import { sql } from "drizzle-orm";
import {
  boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";
import type { MealItem, PlanDocument, NutrientProfile, HouseholdMeasure, Anamnesis, EnergyCalculation, TargetInput, Totals, RecipeDef } from "@porcao/core";

const id = () => text("id").primaryKey().default(sql`gen_random_uuid()::text`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/** Exclusão lógica: some da interface, mas fica no banco e na auditoria. */
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ───────────── Acesso ─────────────
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  /** nome de usuário opcional para entrar sem e-mail (ex.: "ronicardoso") */
  username: text("username"),
  name: text("name").notNull(),
  role: text("role", { enum: ["nutritionist", "patient", "secretary"] }).notNull(),
  passwordHash: text("password_hash"),
  /** para secretária e paciente: a qual nutricionista pertence */
  nutritionistId: text("nutritionist_id"),
  canSeeFinance: boolean("can_see_finance").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_username_uq").on(t.username)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // hash do token
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

/** Convites e recuperação de conta (token de uso único, guardado como hash). */
export const accessTokens = pgTable("access_tokens", {
  id: text("id").primaryKey(), // hash do token
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose", { enum: ["invite", "reset"] }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** Personalização e preferências do profissional. */
export const nutritionistSettings = pgTable("nutritionist_settings", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  brandName: text("brand_name").notNull().default("Porção"),
  logoFileId: text("logo_file_id"),
  primaryColor: text("primary_color").notNull().default("#0f766e"),
  crn: text("crn"),
  bio: text("bio"),
  specialties: text("specialties").array().notNull().default(sql`'{}'::text[]`),
  locations: jsonb("locations").$type<{ name: string; address: string }[]>().notNull().default([]),
  publicSlug: text("public_slug"),
  favoriteFormulas: jsonb("favorite_formulas").$type<{ population: string; formulaId: string; version: number }[]>().notNull().default([]),
  defaultShowNutrients: boolean("default_show_nutrients").notNull().default(false),
  patientAppItems: jsonb("patient_app_items").$type<Record<string, boolean>>().notNull().default({}),
  documentFooter: text("document_footer"),
  retentionYears: integer("retention_years").notNull().default(20),
  agenda: jsonb("agenda").$type<Partial<import("./services/settings").AgendaSettings>>(),
  /** Dados profissionais (entram no recibo): nome completo, CRN, CPF, telefone e endereço. */
  professional: jsonb("professional").$type<Partial<import("./services/settings").ProfessionalData>>(),
});

// ───────────── Pacientes e prontuário ─────────────
/** Locais de atendimento do nutricionista (consultório, academia, clube…). */
export const serviceLocations = pgTable("service_locations", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("service_locations_nutri_idx").on(t.nutritionistId)]);

export const patients = pgTable("patients", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull().references(() => users.id),
  userId: text("user_id").references(() => users.id),
  fullName: text("full_name").notNull(),
  birthDate: date("birth_date"), // pode faltar em paciente importado do Dietbox
  email: text("email"),
  mobile: text("mobile"),
  /** CPF criptografado (AES-256-GCM). Nunca exibido completo na interface. */
  cpfEncrypted: text("cpf_encrypted"),
  cpfHash: text("cpf_hash"), // HMAC para detectar duplicidade sem decifrar
  sex: text("sex", { enum: ["M", "F"] }),
  /** origem externa (ex.: "dietbox:123"), para importar sem duplicar */
  externalRef: text("external_ref"),
  notes: text("notes"),
  /** local de atendimento (Configurações › Locais de atendimento) */
  locationId: text("location_id").references(() => serviceLocations.id),
  archived: boolean("archived").notNull().default(false),
  /** Acesso ao app do paciente: liga/desliga manual + regra de desativação automática */
  appAccessEnabled: boolean("app_access_enabled").notNull().default(true),
  /** { mode: "manual" | "dias" | "apos_previsao", days } — "dias": X dias a partir de appAccessFrom; "apos_previsao": X dias após a última previsão de retorno */
  appAccessRule: jsonb("app_access_rule").$type<{ mode: "manual" | "dias" | "apos_previsao"; days: number }>(),
  appAccessFrom: timestamp("app_access_from", { withTimezone: true }),
  /** Login manual do app (pedido do Jorge, 16/12). Vazio = e-mail do cadastro. Guardado em minúsculas. */
  appLogin: text("app_login"),
  /** Senha manual do app, criptografada (AES-256-GCM, como o CPF) para o convite poder mostrá-la. Vazio = CPF do cadastro. */
  appPasswordEnc: text("app_password_enc"),
  consentDataAt: timestamp("consent_data_at", { withTimezone: true }),
  consentPhotosAt: timestamp("consent_photos_at", { withTimezone: true }),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("patients_nutri_idx").on(t.nutritionistId), uniqueIndex("patients_cpf_uq").on(t.nutritionistId, t.cpfHash)]);

/** Anamnese: cada revisão é uma linha nova (histórico preservado). */
export const anamneses = pgTable("anamneses", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  data: jsonb("data").$type<Anamnesis>().notNull(),
  changeNote: text("change_note"),
  authorId: text("author_id").notNull(),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("anamneses_patient_idx").on(t.patientId)]);

/** Consulta: o cartão da linha do tempo. Avaliação, anamnese, meta e dieta do mesmo dia entram nela. */
export const consultations = pgTable("consultations", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  date: date("date").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  private: boolean("private").notNull().default(true),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  deletedAt: deletedAt(),
}, (t) => [index("consultations_patient_idx").on(t.patientId, t.date)]);

/** Prontuário: linha do tempo (consulta, retorno, nota, recordatório 24h, exame, orientação…). */
export const records = pgTable("records", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  kind: text("kind").notNull(), // consulta | retorno | nota | recordatorio24h | habitos | exame | orientacao | questionario | anexo
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  private: boolean("private").notNull().default(true), // nota privada × compartilhada com o paciente
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  authorId: text("author_id").notNull(),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("records_patient_idx").on(t.patientId, t.occurredAt)]);

/** Arquivos privados (fotos, anexos, exames). Servidos só por link temporário assinado. */
export const files = pgTable("files", {
  id: id(),
  ownerNutritionistId: text("owner_nutritionist_id").notNull(),
  patientId: text("patient_id").references(() => patients.id),
  storageKey: text("storage_key").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  originalName: text("original_name"),
  uploadedBy: text("uploaded_by").notNull(),
  sharedWithPatient: boolean("shared_with_patient").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("files_patient_idx").on(t.patientId)]);

// ───────────── Avaliação física ─────────────
export const assessments = pgTable("assessments", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  date: date("date").notNull(),
  weightKg: doublePrecision("weight_kg"),
  heightCm: doublePrecision("height_cm"),
  circumferences: jsonb("circumferences").$type<Record<string, { right?: number | null; left?: number | null; value?: number | null; point?: string | null }>>().notNull().default({}),
  method: text("method"), // "JP7" | "bioimpedancia" | "manual"
  skinfolds: jsonb("skinfolds").$type<Record<string, number | null>>().notNull().default({}),
  bioimpedance: jsonb("bioimpedance").$type<{ device?: string; bodyFatPct?: number; fatFreeMassKg?: number; waterPct?: number; notes?: string; resistance?: number; reactance?: number } | null>(),
  result: jsonb("result").$type<Record<string, unknown> | null>(),
  status: text("status", { enum: ["parcial", "completa"] }).notNull(),
  sharedWithPatient: boolean("shared_with_patient").notNull().default(false),
  notes: text("notes"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("assessments_patient_idx").on(t.patientId, t.date)]);

export const photos = pgTable("photos", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  assessmentId: text("assessment_id").references(() => assessments.id),
  fileId: text("file_id").notNull().references(() => files.id),
  position: text("position").notNull(), // frente | perfil | costas | personalizada
  takenOn: date("taken_on").notNull(),
  consent: boolean("consent").notNull(),
  createdAt: createdAt(),
}, (t) => [index("photos_patient_idx").on(t.patientId)]);

// ───────────── Metas ─────────────
export const targets = pgTable("targets", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  energy: jsonb("energy").$type<EnergyCalculation>().notNull(),
  input: jsonb("input").$type<TargetInput>().notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("targets_patient_idx").on(t.patientId)]);

// ───────────── Alimentos ─────────────
export const foodSources = pgTable("food_sources", {
  code: text("code").primaryKey(), // TACO | TBCA | IBGE | FATSECRET | ROTULO
  name: text("name").notNull(),
  priority: integer("priority").notNull(),
  version: text("version"),
  status: text("status").notNull(), // "dados reais importados" | "aguardando importação" | "aguardando credencial" | "disponível"
  license: text("license"),
  url: text("url"),
  importedCount: integer("imported_count").notNull().default(0),
  notes: text("notes"),
});

export const foods = pgTable("foods", {
  id: id(),
  sourceCode: text("source_code").notNull().references(() => foodSources.code),
  sourceRef: text("source_ref"), // id na tabela de origem
  ownerId: text("owner_id"), // cadastro por rótulo: de qual nutricionista
  name: text("name").notNull(),
  searchText: text("search_text").notNull(), // normalizado sem acento (nome, marca, grupo, sinônimos)
  brand: text("brand"),
  groupName: text("group_name"),
  preparation: text("preparation"),
  basisGrams: doublePrecision("basis_grams").notNull().default(100),
  gramsPerMl: doublePrecision("grams_per_ml"),
  nutrients: jsonb("nutrients").$type<NutrientProfile>().notNull(),
  measures: jsonb("measures").$type<HouseholdMeasure[]>().notNull().default([]),
  ingredients: text("ingredients").array(),
  allergens: text("allergens").array(),
  /** cada atualização gera nova revisão; dietas guardam snapshot, então nada muda nelas */
  revision: integer("revision").notNull().default(1),
  archived: boolean("archived").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("foods_search_idx").on(t.searchText), uniqueIndex("foods_source_ref_uq").on(t.sourceCode, t.sourceRef)]);

export const recipes = pgTable("recipes", {
  id: id(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  definition: jsonb("definition").$type<RecipeDef>().notNull(),
  favorite: boolean("favorite").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("recipes_owner_idx").on(t.ownerId)]);

// ───────────── Biblioteca de refeições ─────────────
export const mealTemplates = pgTable("meal_templates", {
  id: id(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  groupName: text("group_name"),
  favorite: boolean("favorite").notNull().default(false),
  archived: boolean("archived").notNull().default(false),
  notes: text("notes"),
  preparation: text("preparation"),
  currentVersionId: text("current_version_id"),
  /** exclusão lógica: some das listas; dietas guardam cópia e não mudam */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("meal_templates_owner_idx").on(t.ownerId)]);

/** Versão imutável de uma refeição salva. Editar a refeição cria uma versão nova. */
export const mealTemplateVersions = pgTable("meal_template_versions", {
  id: id(),
  templateId: text("template_id").notNull().references(() => mealTemplates.id),
  versionNumber: integer("version_number").notNull(),
  items: jsonb("items").$type<MealItem[]>().notNull(),
  totals: jsonb("totals").$type<Totals>().notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("mtv_uq").on(t.templateId, t.versionNumber)]);

/** Modelo de dia: várias refeições prontas reunidas. */
export const dayTemplates = pgTable("day_templates", {
  id: id(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  document: jsonb("document").$type<PlanDocument>().notNull(),
  archived: boolean("archived").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("day_templates_owner_idx").on(t.ownerId)]);

// ───────────── Plano do paciente ─────────────
export const dietPlans = pgTable("diet_plans", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  name: text("name").notNull(),
  targetId: text("target_id").references(() => targets.id),
  /** rascunho salvo automaticamente (recuperado após interrupção) */
  draft: jsonb("draft").$type<PlanDocument>().notNull(),
  draftRevision: integer("draft_revision").notNull().default(0),
  draftSavedAt: timestamp("draft_saved_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status", { enum: ["rascunho", "publicado", "arquivado"] }).notNull().default("rascunho"),
  createdAt: createdAt(),
}, (t) => [index("diet_plans_patient_idx").on(t.patientId)]);

/** Versão publicada: imutável. O diário aponta para a versão vigente no dia. */
export const planVersions = pgTable("plan_versions", {
  id: id(),
  planId: text("plan_id").notNull().references(() => dietPlans.id),
  patientId: text("patient_id").notNull().references(() => patients.id),
  versionNumber: integer("version_number").notNull(),
  document: jsonb("document").$type<PlanDocument>().notNull(),
  totalsByDay: jsonb("totals_by_day").$type<Record<string, Totals>>().notNull(),
  targetSnapshot: jsonb("target_snapshot").$type<TargetInput | null>(),
  validFrom: date("valid_from").notNull(),
  /** proteção contra publicação duplicada (duplo clique / reenvio) */
  idempotencyKey: text("idempotency_key").notNull(),
  sourceDraftRevision: integer("source_draft_revision").notNull(),
  publishedBy: text("published_by").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("pv_idem_uq").on(t.planId, t.idempotencyKey), uniqueIndex("pv_num_uq").on(t.planId, t.versionNumber), index("pv_patient_idx").on(t.patientId)]);

// ───────────── Diário do paciente ─────────────
export const diaryEntries = pgTable("diary_entries", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  /** versão da dieta vigente naquele dia (preservada mesmo após revisões) */
  planVersionId: text("plan_version_id").references(() => planVersions.id),
  date: date("date").notNull(),
  time: text("time").notNull(),
  slotId: text("slot_id"),
  slotLabel: text("slot_label"),
  offPlan: boolean("off_plan").notNull().default(false),
  text: text("text").notNull().default(""),
  photoFileId: text("photo_file_id").references(() => files.id),
  hunger: integer("hunger"),
  satiety: integer("satiety"),
  symptoms: text("symptoms"),
  createdAt: createdAt(),
}, (t) => [index("diary_patient_idx").on(t.patientId, t.date)]);

export const diaryComments = pgTable("diary_comments", {
  id: id(),
  entryId: text("entry_id").notNull().references(() => diaryEntries.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
});

export const waterLogs = pgTable("water_logs", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  date: date("date").notNull(),
  ml: integer("ml").notNull(),
  createdAt: createdAt(),
});

export const reminders = pgTable("reminders", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  kind: text("kind").notNull(), // agua | refeicao | outro
  time: text("time").notNull(),
  label: text("label").notNull(),
  active: boolean("active").notNull().default(true),
});

// ───────────── Consultório ─────────────
export const services = pgTable("services", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull(),
  name: text("name").notNull(),
  durationMin: integer("duration_min").notNull(),
  priceCents: integer("price_cents").notNull(),
  modality: text("modality").notNull(), // presencial | online
  active: boolean("active").notNull().default(true),
});

export const appointments = pgTable("appointments", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull(),
  patientId: text("patient_id").references(() => patients.id),
  serviceId: text("service_id").references(() => services.id),
  /** consulta (paciente cadastrado, com horário) · previsao (previsão de retorno, só a data) · livre (texto livre, ex.: paciente novo) · retorno/bloqueio (antigos) */
  kind: text("kind", { enum: ["consulta", "previsao", "livre", "retorno", "bloqueio"] }).notNull(),
  /** Itens sem horário (previsão de retorno) aparecem no topo do dia. */
  allDay: boolean("all_day").notNull().default(false),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  status: text("status", { enum: ["agendada", "confirmada", "realizada", "cancelada", "faltou"] }).notNull().default("agendada"),
  modality: text("modality").notNull().default("presencial"),
  videoRoom: text("video_room"),
  notes: text("notes"),
  createdAt: createdAt(),
}, (t) => [index("appt_time_idx").on(t.nutritionistId, t.startsAt)]);

export const messages = pgTable("messages", {
  id: id(),
  patientId: text("patient_id").notNull().references(() => patients.id),
  authorId: text("author_id").notNull(),
  text: text("text").notNull(),
  fileId: text("file_id").references(() => files.id),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("messages_patient_idx").on(t.patientId, t.createdAt)]);

export const questionnaireTemplates = pgTable("questionnaire_templates", {
  id: id(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  questions: jsonb("questions").$type<{ id: string; label: string; type: "texto" | "numero" | "escolha"; options?: string[] }[]>().notNull(),
  createdAt: createdAt(),
});

export const questionnaireResponses = pgTable("questionnaire_responses", {
  id: id(),
  templateId: text("template_id").notNull().references(() => questionnaireTemplates.id),
  patientId: text("patient_id").notNull().references(() => patients.id),
  answers: jsonb("answers").$type<Record<string, unknown> | null>(),
  status: text("status", { enum: ["enviado", "respondido"] }).notNull().default("enviado"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
});

/** Financeiro: consulta realizada (appointment), valor cobrado (charge) e valor recebido (payment) são distintos. */
export const charges = pgTable("charges", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull(),
  patientId: text("patient_id").references(() => patients.id),
  appointmentId: text("appointment_id").references(() => appointments.id),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  sessionsIncluded: integer("sessions_included").notNull().default(1), // pacote
  dueDate: date("due_date"),
  /** Lançamento do financeiro: receita (entrada) ou despesa (saída). */
  kind: text("kind", { enum: ["receita", "despesa"] }).notNull().default("receita"),
  /** Data do lançamento (é por ela que o financeiro separa ano e mês). */
  entryDate: date("entry_date").notNull().default(sql`(now() at time zone 'America/Sao_Paulo')::date`),
  method: text("method"), // pix, dinheiro, credito, debito, transferencia
  paid: boolean("paid").notNull().default(false),
  notes: text("notes"),
  /** número do recibo, dado na primeira vez em que o recibo é gerado */
  receiptNumber: integer("receipt_number"),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("charges_patient_idx").on(t.patientId), index("charges_nutri_idx").on(t.nutritionistId), index("charges_entry_idx").on(t.nutritionistId, t.entryDate)]);
export const payments = pgTable("payments", {
  id: id(),
  chargeId: text("charge_id").references(() => charges.id),
  nutritionistId: text("nutritionist_id").notNull(),
  amountCents: integer("amount_cents").notNull(), // negativo = estorno
  method: text("method").notNull(),
  receivedOn: date("received_on").notNull(),
  createdAt: createdAt(),
}, (t) => [index("payments_charge_idx").on(t.chargeId)]);
export const expenses = pgTable("expenses", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidOn: date("paid_on").notNull(),
});

export const materials = pgTable("materials", {
  id: id(),
  ownerId: text("owner_id").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull(), // lamina | video | link | pdf | modelo
  url: text("url"),
  fileId: text("file_id").references(() => files.id),
  license: text("license"),
  createdAt: createdAt(),
});

/** Auditoria de acesso e alterações a dados sensíveis. */
export const auditLog = pgTable("audit_log", {
  id: id(),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  patientId: text("patient_id"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index("audit_patient_idx").on(t.patientId, t.createdAt)]);

export const integrations = pgTable("integrations", {
  key: text("key").notNull(),
  nutritionistId: text("nutritionist_id").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
}, (t) => [primaryKey({ columns: [t.key, t.nutritionistId] })]);

// ───────────── Recado do nutri (popup no app, 24 h) ─────────────
/** Recado curto que aparece uma única vez, num popup, quando o paciente abre o app nas 24 h seguintes ao envio. */
export const nutriNotices = pgTable("nutri_notices", {
  id: id(),
  nutritionistId: text("nutritionist_id").notNull().references(() => users.id),
  text: text("text").notNull(),
  /** true = vale para todos os pacientes (também os cadastrados depois do envio, dentro das 24 h) */
  allPatients: boolean("all_patients").notNull().default(false),
  /** quantos pacientes estavam no envio (para mostrar "visto por X de Y") */
  recipientCount: integer("recipient_count").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  deletedAt: deletedAt(),
}, (t) => [index("nutri_notices_nutri_idx").on(t.nutritionistId, t.expiresAt)]);

/** Pacientes escolhidos (só quando o recado não é para todos). */
export const nutriNoticeTargets = pgTable("nutri_notice_targets", {
  noticeId: text("notice_id").notNull().references(() => nutriNotices.id, { onDelete: "cascade" }),
  patientId: text("patient_id").notNull().references(() => patients.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.noticeId, t.patientId] }), index("nutri_notice_targets_patient_idx").on(t.patientId)]);

/** Quem já viu o recado: depois de visto ele não aparece de novo. */
export const nutriNoticeViews = pgTable("nutri_notice_views", {
  noticeId: text("notice_id").notNull().references(() => nutriNotices.id, { onDelete: "cascade" }),
  patientId: text("patient_id").notNull().references(() => patients.id, { onDelete: "cascade" }),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.noticeId, t.patientId] })]);
