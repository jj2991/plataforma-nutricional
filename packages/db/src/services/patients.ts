import { and, desc, eq, ilike, or } from "drizzle-orm";
import { ageOn, anamnesisSchema, formatMobile, jacksonPollock7, skinfoldBodyFat, isSkinfoldProtocol, type SkinfoldValues, maskCpf, patientSchema, bmi, type Anamnesis, type PatientInput, type SkinfoldsMm, type TargetInput, type EnergyCalculation, targetInputSchema } from "@porcao/core";
import { db } from "../client";
import { anamneses, assessments, patients, records, targets, users } from "../schema";
import { assertPatientAccess, audit, Conflict, Invalid, requireNutritionist, requireStaff, type Actor } from "./context";
import { decrypt, encrypt, hmac } from "./security";
import { createUser, issueToken } from "./auth";

export type PatientRow = typeof patients.$inferSelect;

export function publicPatient(p: PatientRow) {
  return {
    id: p.id,
    fullName: p.fullName,
    birthDate: p.birthDate,
    age: ageOn(p.birthDate),
    email: p.email,
    mobile: formatMobile(p.mobile),
    cpfMasked: maskCpf(decrypt(p.cpfEncrypted)),
    sex: p.sex,
    archived: p.archived,
    hasAccount: !!p.userId,
    createdAt: p.createdAt,
  };
}

export async function createPatient(actor: Actor, input: PatientInput) {
  requireStaff(actor);
  const r = patientSchema.safeParse(input);
  if (!r.success) throw new Invalid("Verifique os campos", r.error.flatten().fieldErrors);
  const v = r.data;
  const cpfHash = hmac(v.cpf);
  const dup = await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.cpfHash, cpfHash)) });
  if (dup) throw new Conflict("Já existe paciente com este CPF", { id: dup.id });
  const [p] = await db.insert(patients).values({
    nutritionistId: actor.nutritionistId, fullName: v.fullName, birthDate: v.birthDate, email: v.email, mobile: v.mobile,
    cpfEncrypted: encrypt(v.cpf), cpfHash, sex: v.sex, consentDataAt: new Date(),
  }).returning();
  await audit(actor, "create", "patient", p.id, p.id);
  return publicPatient(p);
}

export async function listPatients(actor: Actor, q = "", archived = false) {
  requireStaff(actor);
  const cond = [eq(patients.nutritionistId, actor.nutritionistId), eq(patients.archived, archived)];
  if (q.trim()) cond.push(or(ilike(patients.fullName, `%${q}%`), ilike(patients.email, `%${q}%`))!);
  const rows = await db.select().from(patients).where(and(...cond)).orderBy(patients.fullName);
  return rows.map(publicPatient);
}

export async function getPatient(actor: Actor, id: string) {
  const p = await assertPatientAccess(actor, id, { patientMay: true });
  return publicPatient(p);
}

/** Mostra o CPF completo: só nutricionista, e fica registrado na auditoria. */
export async function revealCpf(actor: Actor, id: string) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, id, { clinical: true });
  await audit(actor, "reveal_cpf", "patient", id, id);
  return decrypt(p.cpfEncrypted);
}

export async function setArchived(actor: Actor, id: string, archived: boolean) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, id, { clinical: true });
  await db.update(patients).set({ archived }).where(eq(patients.id, id));
  await audit(actor, archived ? "archive" : "reactivate", "patient", id, id);
}

/** Convite individual: cria conta do paciente sem senha e devolve link de primeiro acesso. */
export async function invitePatient(actor: Actor, id: string) {
  requireStaff(actor);
  const p = await assertPatientAccess(actor, id);
  let userId = p.userId;
  if (!userId) {
    const existing = await db.query.users.findFirst({ where: eq(users.email, p.email) });
    if (existing) throw new Conflict("Já existe uma conta com este e-mail");
    const u = await createUser({ email: p.email, name: p.fullName, role: "patient", nutritionistId: p.nutritionistId });
    userId = u.id;
    await db.update(patients).set({ userId }).where(eq(patients.id, id));
  }
  const token = await issueToken(userId, "invite", 72);
  await audit(actor, "invite", "patient", id, id);
  return { token, path: `/primeiro-acesso?token=${token}` };
}

// ───── Anamnese (histórico preservado) ─────
export async function saveAnamnesis(actor: Actor, patientId: string, data: Partial<Anamnesis>, changeNote?: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const parsed = anamnesisSchema.parse(data);
  const [a] = await db.insert(anamneses).values({ patientId, data: parsed, changeNote: changeNote ?? null, authorId: actor.id }).returning();
  await db.insert(records).values({ patientId, kind: "anamnese", title: changeNote ? `Anamnese revisada: ${changeNote}` : "Anamnese registrada", authorId: actor.id, data: { anamnesisId: a.id } });
  return a;
}
export async function anamnesisHistory(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(anamneses).where(eq(anamneses.patientId, patientId)).orderBy(desc(anamneses.createdAt));
}
export async function latestRestrictions(patientId: string) {
  const a = await db.query.anamneses.findFirst({ where: eq(anamneses.patientId, patientId), orderBy: desc(anamneses.createdAt) });
  return { allergies: a?.data.allergies ?? [], intolerances: a?.data.intolerances ?? [], aversions: a?.data.aversions ?? [] };
}

// ───── Prontuário ─────
export async function addRecord(actor: Actor, patientId: string, r: { kind: string; title: string; content?: string; private?: boolean; data?: Record<string, unknown>; occurredAt?: Date }) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const [row] = await db.insert(records).values({ patientId, kind: r.kind, title: r.title, content: r.content ?? "", private: r.private ?? true, data: r.data ?? {}, occurredAt: r.occurredAt ?? new Date(), authorId: actor.id }).returning();
  return row;
}
export async function timeline(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: actor.role !== "patient", patientMay: true });
  const rows = await db.select().from(records).where(eq(records.patientId, patientId)).orderBy(desc(records.occurredAt));
  return actor.role === "patient" ? rows.filter((r) => !r.private) : rows;
}

// ───── Avaliação física ─────
export interface AssessmentInput {
  date: string;
  weightKg?: number | null;
  heightCm?: number | null;
  circumferences?: Record<string, { right?: number | null; left?: number | null; value?: number | null; point?: string | null }>;
  /** Protocolo de dobras (JP7, GUEDES3, DURNIN4, FAULKNER4, PETROSKI4), "bioimpedancia" ou "manual". */
  method?: string | null;
  skinfolds?: SkinfoldsMm | SkinfoldValues;
  bioimpedance?: { device?: string; bodyFatPct?: number; fatFreeMassKg?: number; waterPct?: number; notes?: string } | null;
  notes?: string;
  sharedWithPatient?: boolean;
}
export async function saveAssessment(actor: Actor, patientId: string, a: AssessmentInput) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, patientId, { clinical: true });
  const age = ageOn(p.birthDate, new Date(a.date));
  let result: Record<string, unknown> | null = {};
  let status: "parcial" | "completa" = "completa";
  if (a.weightKg && a.heightCm) result.bmi = bmi(a.weightKg, a.heightCm);
  if (isSkinfoldProtocol(a.method)) {
    const r = skinfoldBodyFat({ protocol: a.method, sex: p.sex, ageYears: age, skinfolds: a.skinfolds ?? {}, weightKg: a.weightKg });
    result.skinfold = r;
    if (a.method === "JP7") result.jp7 = jacksonPollock7({ sex: p.sex, ageYears: age, skinfolds: a.skinfolds ?? {}, weightKg: a.weightKg });
    if (r.status === "parcial") status = "parcial";
  } else if (a.method === "bioimpedancia") {
    if (a.bioimpedance?.bodyFatPct === undefined) status = "parcial";
  }
  if (!a.weightKg) status = "parcial";
  const [row] = await db.insert(assessments).values({
    patientId, date: a.date, weightKg: a.weightKg ?? null, heightCm: a.heightCm ?? null, circumferences: a.circumferences ?? {},
    method: a.method ?? null, skinfolds: (a.skinfolds ?? {}) as Record<string, number | null>, bioimpedance: a.bioimpedance ?? null, result, status,
    notes: a.notes ?? null, sharedWithPatient: a.sharedWithPatient ?? false,
  }).returning();
  await db.insert(records).values({ patientId, kind: "avaliacao", title: `Avaliação física (${status})`, authorId: actor.id, data: { assessmentId: row.id }, occurredAt: new Date(a.date) });
  return row;
}
export async function listAssessments(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: actor.role !== "patient", patientMay: true });
  const rows = await db.select().from(assessments).where(eq(assessments.patientId, patientId)).orderBy(assessments.date);
  return actor.role === "patient" ? rows.filter((r) => r.sharedWithPatient) : rows;
}
export async function latestWeight(patientId: string) {
  return db.query.assessments.findFirst({ where: and(eq(assessments.patientId, patientId)), orderBy: desc(assessments.date) });
}

// ───── Metas ─────
export async function saveTarget(actor: Actor, patientId: string, energy: EnergyCalculation, input: TargetInput) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const parsed = targetInputSchema.safeParse(input);
  if (!parsed.success) throw new Invalid("Meta inválida", parsed.error.flatten());
  if (Math.abs(energy.targetKcal - input.energyKcal) > 1e-6) throw new Invalid("A meta energética difere do cálculo registrado");
  const [t] = await db.insert(targets).values({ patientId, energy, input, createdBy: actor.id }).returning();
  await db.insert(records).values({ patientId, kind: "meta", title: `Meta: ${Math.round(input.energyKcal)} kcal (${energy.method === "manual" ? "manual" : energy.formulaId})`, authorId: actor.id, data: { targetId: t.id } });
  return t;
}
export async function latestTarget(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  return (await db.query.targets.findFirst({ where: eq(targets.patientId, patientId), orderBy: desc(targets.createdAt) })) ?? null;
}

// ───── Fotos de evolução (vinculadas à data, posição e autorização) ─────
import { photos } from "../schema";
export async function addPhoto(actor: Actor, patientId: string, v: { fileId: string; position: string; takenOn: string; consent: boolean; assessmentId?: string | null }) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, patientId, { clinical: true });
  if (!v.consent && !p.consentPhotosAt) throw new Invalid("Registre a autorização do paciente para fotos");
  if (v.consent && !p.consentPhotosAt) await db.update(patients).set({ consentPhotosAt: new Date() }).where(eq(patients.id, patientId));
  const [row] = await db.insert(photos).values({ patientId, fileId: v.fileId, position: v.position, takenOn: v.takenOn, consent: true, assessmentId: v.assessmentId ?? null }).returning();
  await audit(actor, "add_photo", "photo", row.id, patientId);
  return row;
}
export async function listPhotos(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(photos).where(eq(photos.patientId, patientId)).orderBy(photos.takenOn);
}
