import { and, inArray, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { weltman, deurenberg, kyleBia, skinfoldSum, ageOn, anamnesisSchema, formatMobile, jacksonPollock7, skinfoldBodyFat, isSkinfoldProtocol, type SkinfoldValues, maskCpf, patientSchema, bmi, type Anamnesis, type PatientInput, type SkinfoldsMm, type TargetInput, type EnergyCalculation, targetInputSchema } from "@porcao/core";
import { db } from "../client";
import { anamneses, assessments, patients, records, serviceLocations, targets, users } from "../schema";
import { professionalDataOf, resolveLocationId } from "./settings";
import { appAccessState, assertPatientAccess, audit, Conflict, Invalid, renewAppAccess, requireNutritionist, requireStaff, type Actor, type AppAccessRule } from "./context";
import { decrypt, encrypt, hmac, signAssessmentPdf, verifyAssessmentPdf } from "./security";
import { ensurePatientUser } from "./auth";

export type PatientRow = typeof patients.$inferSelect;

/** Data escolhida (AAAA-MM-DD) ao meio-dia de Brasília; hoje mantém o horário atual. */
function atNoon(date: string) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return date === today ? new Date() : new Date(`${date}T12:00:00-03:00`);
}

export function publicPatient(p: PatientRow) {
  return {
    id: p.id,
    fullName: p.fullName,
    birthDate: p.birthDate,
    age: p.birthDate ? ageOn(p.birthDate) : null,
    email: p.email,
    mobile: p.mobile ? formatMobile(p.mobile) : null,
    cpfMasked: p.cpfEncrypted ? maskCpf(decrypt(p.cpfEncrypted)) : null,
    sex: p.sex,
    /** cadastro incompleto (ex.: paciente trazido do Dietbox sem nascimento, sexo, contato ou CPF) */
    incomplete: !p.birthDate || !p.sex || !p.email || !p.mobile || !p.cpfEncrypted,
    notes: p.notes,
    locationId: p.locationId,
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
  const cpfHash = v.cpf ? hmac(v.cpf) : null;
  const dup = cpfHash ? await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.cpfHash, cpfHash)) }) : null;
  if (dup) throw new Conflict("Já existe paciente com este CPF", { id: dup.id });
  const [p] = await db.insert(patients).values({
    nutritionistId: actor.nutritionistId, fullName: v.fullName, birthDate: v.birthDate, email: v.email, mobile: v.mobile,
    cpfEncrypted: v.cpf ? encrypt(v.cpf) : null, cpfHash, sex: v.sex, notes: v.notes || null, locationId: await resolveLocationId(actor, v.locationId), consentDataAt: new Date(),
  }).returning();
  await audit(actor, "create", "patient", p.id, p.id);
  return publicPatient(p);
}

/** Completar/editar o cadastro (ex.: paciente trazido do Dietbox sem nascimento, sexo, contato ou CPF). */
export async function updatePatient(actor: Actor, id: string, input: PatientInput) {
  requireStaff(actor);
  const cur = await assertPatientAccess(actor, id);
  // Editar cadastro: CPF em branco mantém o que já está guardado (não precisa redigitar).
  if (!String(input?.cpf ?? "").replace(/\D/g, "") && cur.cpfEncrypted) input = { ...input, cpf: decrypt(cur.cpfEncrypted) };
  const r = patientSchema.safeParse(input);
  if (!r.success) throw new Invalid("Verifique os campos", r.error.flatten().fieldErrors);
  const v = r.data;
  const cpfHash = v.cpf ? hmac(v.cpf) : null;
  const dup = cpfHash ? await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.cpfHash, cpfHash)) }) : null;
  if (dup && dup.id !== id) throw new Conflict("Já existe paciente com este CPF", { id: dup.id });
  const [p] = await db.update(patients).set({
    fullName: v.fullName, birthDate: v.birthDate, email: v.email, mobile: v.mobile,
    cpfEncrypted: v.cpf ? encrypt(v.cpf) : null, cpfHash, sex: v.sex, notes: v.notes || null, locationId: await resolveLocationId(actor, v.locationId),
  }).where(eq(patients.id, id)).returning();
  await audit(actor, "update", "patient", id, id);
  return publicPatient(p);
}

export type PatientSort = "ultima" | "nome" | "nome-desc" | "criacao";
export interface ListOptions { archived?: boolean; sort?: PatientSort; locationId?: string; limit?: number; onlyWithConsultation?: boolean }

const TZ_SQL = sql.raw("'America/Sao_Paulo'");
/**
 * Última consulta de cada paciente: a data mais recente (até agora) entre a agenda (consulta realizada,
 * confirmada ou pendente que já passou), avaliações, anamneses, gasto energético, planos, anotações de
 * consulta e o texto do dia no Resumo. Assim vale também para o histórico trazido do Dietbox.
 * Datas sem horário contam como o começo do dia; o horário da agenda desempata no mesmo dia.
 */
async function lastConsultations(nutritionistId: string) {
  const r = await db.execute<{ patient_id: string; last_at: Date }>(sql`
    with mine as (select id from patients where nutritionist_id = ${nutritionistId} and deleted_at is null),
    d as (
      select patient_id, starts_at as at from appointments where patient_id in (select id from mine) and kind in ('consulta','retorno') and status not in ('cancelada','faltou')
      union all select patient_id, (date::timestamp at time zone ${TZ_SQL}) from assessments where patient_id in (select id from mine) and deleted_at is null
      union all select patient_id, (date::timestamp at time zone ${TZ_SQL}) from consultations where patient_id in (select id from mine) and deleted_at is null
      union all select patient_id, created_at from anamneses where patient_id in (select id from mine) and deleted_at is null
      union all select patient_id, created_at from targets where patient_id in (select id from mine) and deleted_at is null
      union all select patient_id, (valid_from::timestamp at time zone ${TZ_SQL}) from plan_versions where patient_id in (select id from mine)
      union all select patient_id, occurred_at from records where patient_id in (select id from mine) and deleted_at is null and kind in ('consulta','retorno','evolucao')
    )
    select patient_id, max(at) as last_at from d where at <= now() group by patient_id`);
  return new Map(r.rows.map((x) => [x.patient_id, new Date(x.last_at)]));
}

const dayInTz = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
/** Ordem de cadastro: quem foi trazido do Dietbox segue a ordem de cadastro de lá (id crescente). */
const dietboxSeq = (ref: string | null) => (ref?.startsWith("dietbox:") ? Number(ref.slice(8)) || 0 : null);
const collator = new Intl.Collator("pt-BR", { sensitivity: "base" });

export async function listPatients(actor: Actor, q = "", opts: ListOptions = {}) {
  requireStaff(actor);
  const { archived = false, sort = "nome", locationId, limit, onlyWithConsultation } = opts;
  const cond = [eq(patients.nutritionistId, actor.nutritionistId), eq(patients.archived, archived), isNull(patients.deletedAt)];
  if (q.trim()) cond.push(or(ilike(patients.fullName, `%${q.trim()}%`), ilike(patients.email, `%${q.trim()}%`))!);
  if (locationId === "sem") cond.push(isNull(patients.locationId));
  else if (locationId) cond.push(eq(patients.locationId, locationId));
  const [rows, last, locs] = await Promise.all([
    db.select().from(patients).where(and(...cond)),
    lastConsultations(actor.nutritionistId),
    db.select({ id: serviceLocations.id, name: serviceLocations.name }).from(serviceLocations).where(and(eq(serviceLocations.nutritionistId, actor.nutritionistId), isNull(serviceLocations.deletedAt))),
  ]);
  const locName = new Map(locs.map((l) => [l.id, l.name]));
  let list = rows.map((p) => ({ p, last: last.get(p.id) ?? null }));
  if (onlyWithConsultation) list = list.filter((x) => x.last);
  const byName = (a: typeof list[number], b: typeof list[number]) => collator.compare(a.p.fullName, b.p.fullName);
  list.sort((a, b) => {
    if (sort === "nome-desc") return -byName(a, b);
    if (sort === "ultima") return (b.last?.getTime() ?? -Infinity) - (a.last?.getTime() ?? -Infinity) || byName(a, b);
    if (sort === "criacao") {
      // cadastrados aqui (mais novos) primeiro; depois os do Dietbox, do mais novo para o mais antigo
      const sa = dietboxSeq(a.p.externalRef), sb = dietboxSeq(b.p.externalRef);
      if (sa === null && sb === null) return b.p.createdAt.getTime() - a.p.createdAt.getTime();
      if (sa === null) return -1;
      if (sb === null) return 1;
      return sb - sa || byName(a, b);
    }
    return byName(a, b);
  });
  if (limit) list = list.slice(0, limit);
  return list.map(({ p, last: l }) => ({
    ...publicPatient(p),
    lastConsultation: l ? dayInTz(l) : null,
    locationName: p.locationId ? locName.get(p.locationId) ?? null : null,
    fromDietbox: !!dietboxSeq(p.externalRef),
  }));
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
  return p.cpfEncrypted ? decrypt(p.cpfEncrypted) : null;
}

export async function setArchived(actor: Actor, id: string, archived: boolean) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, id, { clinical: true });
  await db.update(patients).set({ archived }).where(eq(patients.id, id));
  await audit(actor, archived ? "archive" : "reactivate", "patient", id, id);
}

/**
 * Apaga o paciente da clínica (exclusão lógica): some das listas, o acesso ao app é desativado
 * e o CPF fica livre para um novo cadastro. Os dados clínicos ficam guardados e auditados.
 */
export async function deletePatient(actor: Actor, id: string) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, id, { clinical: true });
  await db.update(patients).set({ deletedAt: new Date(), archived: true, cpfHash: `apagado-${id}` }).where(eq(patients.id, id));
  if (p.userId) await db.update(users).set({ active: false }).where(eq(users.id, p.userId));
  await audit(actor, "delete", "patient", id, id);
}

/** Convite individual: cria conta do paciente sem senha e devolve link de primeiro acesso. */
/** O que falta no cadastro para o paciente entrar no app (login = e-mail, senha = CPF). */
export function loginMissing(p: typeof patients.$inferSelect): string[] {
  return [!p.appLogin && !p.email && "e-mail", !p.appPasswordEnc && !p.cpfEncrypted && "CPF"].filter(Boolean) as string[];
}
/**
 * Convite para o app: prepara a conta e devolve o link do app.
 * Login = e-mail do cadastro e senha = CPF (pedido do Jorge, 14/12); não há mais link de primeiro acesso.
 */
export async function invitePatient(actor: Actor, id: string) {
  requireStaff(actor);
  const p = await assertPatientAccess(actor, id);
  const missing = loginMissing(p);
  if (missing.length) throw new Invalid(`Cadastre o ${missing.join(" e o ")} do paciente para liberar o app`);
  await ensurePatientUser(p);
  await audit(actor, "invite", "patient", id, id);
  return { path: "/entrar", email: p.appLogin ?? p.email, password: p.appPasswordEnc ? decrypt(p.appPasswordEnc) : null };
}

// ───── Anamnese (histórico preservado) ─────
/** Editar um registro clínico: confere que é deste paciente e não foi apagado. */
async function ownClinical(kind: "anamnese" | "avaliacao" | "meta", id: string, patientId: string) {
  const t = kind === "anamnese" ? anamneses : kind === "avaliacao" ? assessments : targets;
  const [row] = await db.select({ id: t.id }).from(t).where(and(eq(t.id, id), eq(t.patientId, patientId), isNull(t.deletedAt)));
  if (!row) throw new Invalid("Registro não encontrado");
}
async function moveRecord(key: string, id: string, at: Date, title: string) {
  await db.update(records).set({ occurredAt: at, title }).where(sql`${records.data}->>${key} = ${id}`);
}

export async function saveAnamnesis(actor: Actor, patientId: string, data: Partial<Anamnesis>, changeNote?: string, date?: string, editId?: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const parsed = anamnesisSchema.parse(data);
  const at = date ? atNoon(date) : new Date();
  if (editId) {
    await ownClinical("anamnese", editId, patientId);
    const [a] = await db.update(anamneses).set({ data: parsed, changeNote: changeNote ?? null, createdAt: at }).where(eq(anamneses.id, editId)).returning();
    await moveRecord("anamnesisId", editId, at, changeNote ? `Anamnese revisada: ${changeNote}` : "Anamnese registrada");
    await audit(actor, "update", "anamnese", editId, patientId);
    return a;
  }
  const [a] = await db.insert(anamneses).values({ patientId, data: parsed, changeNote: changeNote ?? null, authorId: actor.id, createdAt: at }).returning();
  await renewAppAccess(patientId, at);
  await db.insert(records).values({ patientId, kind: "anamnese", title: changeNote ? `Anamnese revisada: ${changeNote}` : "Anamnese registrada", authorId: actor.id, data: { anamnesisId: a.id }, occurredAt: at });
  return a;
}
export async function anamnesisHistory(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(anamneses).where(and(eq(anamneses.patientId, patientId), isNull(anamneses.deletedAt))).orderBy(desc(anamneses.createdAt));
}
export async function latestRestrictions(patientId: string) {
  const a = await db.query.anamneses.findFirst({ where: and(eq(anamneses.patientId, patientId), isNull(anamneses.deletedAt)), orderBy: desc(anamneses.createdAt) });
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
  const rows = await db.select().from(records).where(and(eq(records.patientId, patientId), isNull(records.deletedAt))).orderBy(desc(records.occurredAt));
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
  bioimpedance?: { device?: string; bodyFatPct?: number; fatFreeMassKg?: number; waterPct?: number; notes?: string; resistance?: number; reactance?: number } | null;
  notes?: string;
  sharedWithPatient?: boolean;
  /** id da avaliação a editar (em vez de criar outra) */
  editId?: string;
}
export async function saveAssessment(actor: Actor, patientId: string, a: AssessmentInput) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, patientId, { clinical: true });
  const age = p.birthDate ? ageOn(p.birthDate, new Date(a.date)) : null;
  const sex = p.sex;
  let result: Record<string, unknown> | null = {};
  let status: "parcial" | "completa" = "completa";
  if (a.weightKg && a.heightCm) result.bmi = bmi(a.weightKg, a.heightCm);
  if ((isSkinfoldProtocol(a.method) || a.method === "WELTMAN") && (!sex || age === null)) {
    // sem sexo ou data de nascimento não dá para aplicar a fórmula: avaliação fica parcial
    status = "parcial";
    result.missing = [!sex ? "sexo" : null, age === null ? "data de nascimento" : null].filter(Boolean);
  } else if (isSkinfoldProtocol(a.method) && sex && age !== null) {
    const r = skinfoldBodyFat({ protocol: a.method, sex, ageYears: age, skinfolds: a.skinfolds ?? {}, weightKg: a.weightKg });
    result.skinfold = r;
    if (a.method === "JP7") result.jp7 = jacksonPollock7({ sex, ageYears: age, skinfolds: a.skinfolds ?? {}, weightKg: a.weightKg });
    if (r.status === "parcial") status = "parcial";
  } else if (a.method === "WELTMAN" && sex) {
    const abd = (a.circumferences as Record<string, { value?: number | null }> | undefined)?.abdomen?.value ?? null;
    const r = weltman({ sex, abdomenCm: abd, weightKg: a.weightKg, heightCm: a.heightCm });
    result.weltman = r;
    if (r.status === "parcial") status = "parcial";
  } else if (a.method === "DEURENBERG") {
    const r = deurenberg({ sex, ageYears: age, bmi: (result.bmi as number | undefined) ?? null });
    result.elderly = { method: "DEURENBERG", ...r };
    if (r.status === "parcial") status = "parcial";
  } else if (a.method === "KYLE_BIA") {
    const r = kyleBia({ sex, weightKg: a.weightKg ?? null, heightCm: a.heightCm ?? null, resistance: a.bioimpedance?.resistance, reactance: a.bioimpedance?.reactance });
    result.elderly = { method: "KYLE_BIA", ...r };
    if (r.status === "parcial") status = "parcial";
  } else if (a.method === "bioimpedancia") {
    if (a.bioimpedance?.bodyFatPct === undefined) status = "parcial";
  }
  const sum = skinfoldSum((a.skinfolds ?? {}) as SkinfoldValues);
  if (sum.count) result.skinfoldSum = sum;
  if (!a.weightKg) status = "parcial";
  if (a.editId) {
    await ownClinical("avaliacao", a.editId, patientId);
    const [row] = await db.update(assessments).set({
      date: a.date, weightKg: a.weightKg ?? null, heightCm: a.heightCm ?? null, circumferences: a.circumferences ?? {},
      method: a.method ?? null, skinfolds: (a.skinfolds ?? {}) as Record<string, number | null>, bioimpedance: a.bioimpedance ?? null, result, status,
      notes: a.notes ?? null, ...(a.sharedWithPatient !== undefined ? { sharedWithPatient: a.sharedWithPatient } : {}),
    }).where(eq(assessments.id, a.editId)).returning();
    await moveRecord("assessmentId", a.editId, new Date(a.date), `Avaliação física (${status})`);
    await audit(actor, "update", "avaliacao", a.editId, patientId);
    return row;
  }
  const [row] = await db.insert(assessments).values({
    patientId, date: a.date, weightKg: a.weightKg ?? null, heightCm: a.heightCm ?? null, circumferences: a.circumferences ?? {},
    method: a.method ?? null, skinfolds: (a.skinfolds ?? {}) as Record<string, number | null>, bioimpedance: a.bioimpedance ?? null, result, status,
    notes: a.notes ?? null, sharedWithPatient: a.sharedWithPatient ?? false,
  }).returning();
  await db.insert(records).values({ patientId, kind: "avaliacao", title: `Avaliação física (${status})`, authorId: actor.id, data: { assessmentId: row.id }, occurredAt: new Date(a.date) });
  await renewAppAccess(patientId, a.date);
  return row;
}
export async function listAssessments(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: actor.role !== "patient", patientMay: true });
  const rows = await db.select().from(assessments).where(and(eq(assessments.patientId, patientId), isNull(assessments.deletedAt))).orderBy(assessments.date, assessments.createdAt);
  return actor.role === "patient" ? rows.filter((r) => r.sharedWithPatient) : rows;
}
/** App do paciente (e "Ver como paciente"): as avaliações do próprio paciente, só leitura. O acesso é controlado em "Acesso ao app". */
export async function appEvolution(patientId: string) {
  const p = await db.query.patients.findFirst({ where: eq(patients.id, patientId) });
  if (!p || p.deletedAt) return null;
  const rows = await db.select().from(assessments).where(and(eq(assessments.patientId, patientId), isNull(assessments.deletedAt))).orderBy(assessments.date, assessments.createdAt);
  return { patient: { sex: p.sex ?? null, birthDate: p.birthDate ?? null }, assessments: rows.map((a) => ({ id: a.id, date: a.date, weightKg: a.weightKg, heightCm: a.heightCm, method: a.method, circumferences: a.circumferences, skinfolds: a.skinfolds, bioimpedance: a.bioimpedance, result: a.result })) };
}
/** App do paciente: local de atendimento e contato do nutricionista (nome, telefone, Instagram). */
export async function appContact(patientId: string) {
  const p = await db.query.patients.findFirst({ where: eq(patients.id, patientId) });
  if (!p) return null;
  const pro = await professionalDataOf(p.nutritionistId);
  const loc = p.locationId ? await db.query.serviceLocations.findFirst({ where: eq(serviceLocations.id, p.locationId) }) : null;
  // "Seu nutri": tudo dos Dados profissionais, menos o CPF.
  return { name: pro.fullName, crn: pro.crn, phone: pro.phone, email: pro.email, instagram: pro.instagram, address: pro.address, city: pro.city, location: loc && !loc.deletedAt ? loc.name : null };
}
export async function latestWeight(patientId: string) {
  return db.query.assessments.findFirst({ where: and(eq(assessments.patientId, patientId), isNull(assessments.deletedAt)), orderBy: desc(assessments.date) });
}

// ───── Metas ─────
export async function saveTarget(actor: Actor, patientId: string, energy: EnergyCalculation, input: TargetInput, date?: string, editId?: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const parsed = targetInputSchema.safeParse(input);
  if (!parsed.success) throw new Invalid("Meta inválida", parsed.error.flatten());
  if (Math.abs(energy.targetKcal - input.energyKcal) > 1e-6) throw new Invalid("A meta energética difere do cálculo registrado");
  const at = date ? atNoon(date) : new Date();
  const title = `Meta: ${Math.round(input.energyKcal)} kcal (${energy.method === "manual" ? "manual" : energy.formulaId})`;
  if (editId) {
    await ownClinical("meta", editId, patientId);
    const [t] = await db.update(targets).set({ energy, input, createdAt: at }).where(eq(targets.id, editId)).returning();
    await moveRecord("targetId", editId, at, title);
    await audit(actor, "update", "meta", editId, patientId);
    return t;
  }
  const [t] = await db.insert(targets).values({ patientId, energy, input, createdBy: actor.id, createdAt: at }).returning();
  await renewAppAccess(patientId, at);
  await db.insert(records).values({ patientId, kind: "meta", title: `Meta: ${Math.round(input.energyKcal)} kcal (${energy.method === "manual" ? "manual" : energy.formulaId})`, authorId: actor.id, data: { targetId: t.id }, occurredAt: at });
  return t;
}
export async function latestTarget(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  return (await db.query.targets.findFirst({ where: and(eq(targets.patientId, patientId), isNull(targets.deletedAt)), orderBy: desc(targets.createdAt) })) ?? null;
}
export async function listTargets(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(targets).where(and(eq(targets.patientId, patientId), isNull(targets.deletedAt))).orderBy(desc(targets.createdAt));
}

// ───── Exclusão lógica de registros clínicos (somem da tela, ficam na auditoria) ─────
const TABLES = { anamnese: anamneses, avaliacao: assessments, meta: targets, anotacao: records } as const;
export type ClinicalKind = keyof typeof TABLES;
export async function deleteClinical(actor: Actor, kind: ClinicalKind, id: string) {
  requireNutritionist(actor);
  const t = TABLES[kind];
  if (!t) throw new Invalid("Tipo de registro desconhecido");
  const [row] = await db.select({ patientId: t.patientId }).from(t).where(and(eq(t.id, id), isNull(t.deletedAt)));
  if (!row) throw new Invalid("Registro não encontrado");
  await assertPatientAccess(actor, row.patientId, { clinical: true });
  await db.update(t).set({ deletedAt: new Date() }).where(eq(t.id, id));
  await audit(actor, "delete", kind, id, row.patientId);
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

// ───── Acesso ao aplicativo (Cadastro e acesso) ─────
export async function getAppAccess(actor: Actor, id: string) {
  requireStaff(actor);
  const p = await assertPatientAccess(actor, id);
  return { ...(await appAccessState(p)), login: loginInfo(p) };
}
function loginInfo(p: typeof patients.$inferSelect) {
  return { email: p.appLogin ?? p.email, manualLogin: !!p.appLogin, manualPassword: !!p.appPasswordEnc, missing: loginMissing(p) };
}
/** Senha manual (só o nutricionista vê, para mandar ao paciente). */
export async function revealAppPassword(actor: Actor, id: string) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, id);
  await audit(actor, "reveal_app_password", "patient", id, id);
  return { password: p.appPasswordEnc ? decrypt(p.appPasswordEnc) : null };
}
/**
 * Login e senha do app definidos à mão (pedido do Jorge, 16/12). `login`/`password` vazios (null ou "")
 * voltam ao padrão: e-mail do cadastro e CPF. Ausentes = não mexe.
 */
export async function setAppCredentials(actor: Actor, id: string, v: { login?: string | null; password?: string | null }) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, id);
  const set: Partial<typeof patients.$inferInsert> = {};
  if (v.login !== undefined) {
    const login = (v.login ?? "").trim().toLowerCase();
    if (!login) set.appLogin = null;
    else {
      if (!/^[a-z0-9._@+-]{3,60}$/.test(login)) throw new Invalid("Login: de 3 a 60 caracteres, sem espaços nem acentos (letras, números, ponto, hífen, _ ou @).");
      const other = await db.select({ id: patients.id }).from(patients).where(and(isNull(patients.deletedAt), sql`${patients.id} <> ${id}`,
        or(eq(patients.appLogin, login), and(isNull(patients.appLogin), sql`lower(${patients.email}) = ${login}`))));
      const staff = await db.query.users.findFirst({ where: and(or(eq(users.email, login), eq(users.username, login)), sql`${users.role} <> 'patient'`) });
      if (other.length || staff) throw new Conflict("Esse login já está em uso. Escolha outro.");
      set.appLogin = login;
    }
  }
  if (v.password !== undefined) {
    const pw = (v.password ?? "").trim();
    if (!pw) set.appPasswordEnc = null;
    else {
      if (pw.length < 4 || pw.length > 60) throw new Invalid("A senha deve ter de 4 a 60 caracteres.");
      set.appPasswordEnc = encrypt(pw);
    }
  }
  if (Object.keys(set).length) {
    await db.update(patients).set(set).where(eq(patients.id, id));
    await audit(actor, "update", "app_credentials", id, id);
  }
  return getAppAccess(actor, id);
}
/** Liga/desliga o acesso e escolhe a regra de desativação automática. */
export async function setAppAccess(actor: Actor, id: string, v: { enabled?: boolean; rule?: AppAccessRule }) {
  requireStaff(actor);
  const p = await assertPatientAccess(actor, id);
  const set: Partial<typeof patients.$inferInsert> = {};
  if (typeof v.enabled === "boolean") set.appAccessEnabled = v.enabled;
  if (v.rule) {
    const mode = v.rule.mode;
    if (!["manual", "dias", "apos_previsao"].includes(mode)) throw new Invalid("Regra inválida");
    const days = Math.round(Number(v.rule.days));
    if (mode !== "manual" && !(days >= 1 && days <= 3650)) throw new Invalid("Informe de 1 a 3650 dias");
    set.appAccessRule = { mode, days: days >= 1 ? days : 30 };
    // "Daqui a X dias" conta a partir de hoje quando a regra é escolhida.
    const prev = p.appAccessRule;
    if (mode === "dias" && (prev?.mode !== "dias" || prev.days !== days)) set.appAccessFrom = new Date();
  }
  // Reativar manualmente (desligado à mão ou vencido pela regra) recomeça a contagem.
  if (v.enabled === true && !(await appAccessState(p)).active) set.appAccessFrom = new Date();
  if (Object.keys(set).length) await db.update(patients).set(set).where(eq(patients.id, id));
  await audit(actor, "update", "app_access", id, id);
  return getAppAccess(actor, id);
}

// ───── Comparação de avaliações (PDF) ─────
const cleanIds = (ids: string[]) => [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))].slice(0, 300); // "Todas" pode passar de 30 avaliações (pacientes antigos do Dietbox)
/** Link assinado do PDF (30 dias) para enviar ao paciente por WhatsApp/e-mail. */
export async function shareAssessments(actor: Actor, patientId: string, ids: string[]) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const list = cleanIds(ids ?? []);
  if (!list.length) throw new Invalid("Escolha ao menos uma avaliação");
  const rows = await db.select({ id: assessments.id }).from(assessments).where(and(eq(assessments.patientId, patientId), inArray(assessments.id, list), isNull(assessments.deletedAt)));
  if (rows.length !== list.length) throw new Invalid("Avaliação não encontrada");
  const joined = list.join(",");
  const { exp, sig } = signAssessmentPdf(patientId, joined);
  await audit(actor, "share", "avaliacao", patientId, patientId);
  return { path: `/api/avaliacoes/${patientId}?ids=${joined}&e=${exp}&s=${sig}` };
}
/** Dados do PDF: pelo nutricionista logado ou por link assinado. */
export async function assessmentsForPdf(actor: Actor | null, patientId: string, ids: string[], signed?: { exp: number; sig: string }) {
  const list = cleanIds(ids);
  if (signed) {
    if (!verifyAssessmentPdf(patientId, list.join(","), signed.exp, signed.sig)) throw new Invalid("Link expirado ou inválido");
  } else {
    if (!actor) throw new Invalid("Faça login");
    if (actor.role === "patient") await assertPatientAccess(actor, patientId, { patientMay: true }); // o paciente baixa a própria evolução
    else { requireNutritionist(actor); await assertPatientAccess(actor, patientId, { clinical: true }); }
  }
  const p = await db.query.patients.findFirst({ where: and(eq(patients.id, patientId), isNull(patients.deletedAt)) });
  if (!p) throw new Invalid("Paciente não encontrado");
  const rows = list.length ? await db.select().from(assessments).where(and(eq(assessments.patientId, patientId), inArray(assessments.id, list), isNull(assessments.deletedAt))).orderBy(assessments.date) : [];
  const professional = await professionalDataOf(p.nutritionistId);
  return { patient: { fullName: p.fullName, sex: p.sex, birthDate: p.birthDate }, assessments: rows, professional };
}
