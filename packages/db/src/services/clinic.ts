import { and, eq, gt, lt, ne, sql, gte, lte, desc } from "drizzle-orm";
import { db } from "../client";
import { appointments, charges, expenses, payments, services, patients, diaryEntries, messages, questionnaireTemplates, questionnaireResponses, auditLog } from "../schema";
import { assertPatientAccess, Conflict, Forbidden, Invalid, NotFound, requireNutritionist, requireStaff, type Actor } from "./context";

// ───── Agenda ─────
export async function listAppointments(actor: Actor, from: Date, to: Date) {
  requireStaff(actor);
  return db.select({ a: appointments, patientName: patients.fullName }).from(appointments)
    .leftJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.nutritionistId, actor.nutritionistId), gte(appointments.startsAt, from), lt(appointments.startsAt, to)))
    .orderBy(appointments.startsAt);
}

/** Agenda com prevenção de dupla reserva (inclui bloqueios). */
export async function schedule(actor: Actor, a: { patientId?: string | null; serviceId?: string | null; kind: "consulta" | "retorno" | "bloqueio"; startsAt: Date; durationMin: number; modality?: string; notes?: string }, ignoreId?: string) {
  requireStaff(actor);
  if (a.patientId) await assertPatientAccess(actor, a.patientId);
  const endsAt = new Date(a.startsAt.getTime() + a.durationMin * 60000);
  const clash = await db.query.appointments.findFirst({
    where: and(eq(appointments.nutritionistId, actor.nutritionistId), ne(appointments.status, "cancelada"), lt(appointments.startsAt, endsAt), gt(appointments.endsAt, a.startsAt), ignoreId ? ne(appointments.id, ignoreId) : undefined),
  });
  if (clash) throw new Conflict("Horário já ocupado", { clashId: clash.id });
  const values = { nutritionistId: actor.nutritionistId, patientId: a.patientId ?? null, serviceId: a.serviceId ?? null, kind: a.kind, startsAt: a.startsAt, endsAt, modality: a.modality ?? "presencial", notes: a.notes ?? null, videoRoom: a.modality === "online" ? crypto.randomUUID() : null };
  if (ignoreId) {
    const [row] = await db.update(appointments).set(values).where(and(eq(appointments.id, ignoreId), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
    return row;
  }
  const [row] = await db.insert(appointments).values(values).returning();
  return row;
}
export async function setAppointmentStatus(actor: Actor, id: string, status: "agendada" | "confirmada" | "realizada" | "cancelada" | "faltou") {
  requireStaff(actor);
  const [row] = await db.update(appointments).set({ status }).where(and(eq(appointments.id, id), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
  if (!row) throw new NotFound();
  return row;
}
export async function nextAppointment(patientId: string) {
  return db.query.appointments.findFirst({ where: and(eq(appointments.patientId, patientId), gt(appointments.startsAt, new Date()), ne(appointments.status, "cancelada")), orderBy: appointments.startsAt });
}
export async function listServices(actor: Actor) {
  requireStaff(actor);
  return db.select().from(services).where(eq(services.nutritionistId, actor.nutritionistId));
}
export async function createService(actor: Actor, s: { name: string; durationMin: number; priceCents: number; modality: string }) {
  requireNutritionist(actor);
  const [row] = await db.insert(services).values({ ...s, nutritionistId: actor.id }).returning();
  return row;
}

// ───── Financeiro (realizado × cobrado × recebido) ─────
function requireFinance(actor: Actor) {
  if (!actor.canSeeFinance) throw new Forbidden("Sem acesso ao financeiro");
}
export async function createCharge(actor: Actor, c: { patientId?: string | null; appointmentId?: string | null; description: string; amountCents: number; sessionsIncluded?: number; dueDate?: string }) {
  requireFinance(actor);
  if (!(c.amountCents > 0)) throw new Invalid("Valor inválido");
  const [row] = await db.insert(charges).values({ ...c, nutritionistId: actor.nutritionistId, sessionsIncluded: c.sessionsIncluded ?? 1 }).returning();
  return row;
}
export async function registerPayment(actor: Actor, p: { chargeId?: string | null; amountCents: number; method: string; receivedOn: string }) {
  requireFinance(actor);
  const [row] = await db.insert(payments).values({ ...p, nutritionistId: actor.nutritionistId }).returning();
  return row;
}
export async function addExpense(actor: Actor, e: { description: string; amountCents: number; paidOn: string }) {
  requireFinance(actor);
  const [row] = await db.insert(expenses).values({ ...e, nutritionistId: actor.nutritionistId }).returning();
  return row;
}
export async function financeReport(actor: Actor, from: string, to: string) {
  requireFinance(actor);
  const n = actor.nutritionistId;
  const [done] = await db.select({ c: sql<number>`count(*)::int` }).from(appointments).where(and(eq(appointments.nutritionistId, n), eq(appointments.status, "realizada"), gte(appointments.startsAt, new Date(from)), lte(appointments.startsAt, new Date(to + "T23:59:59"))));
  const [charged] = await db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(charges).where(and(eq(charges.nutritionistId, n), gte(charges.createdAt, new Date(from)), lte(charges.createdAt, new Date(to + "T23:59:59"))));
  const [received] = await db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(payments).where(and(eq(payments.nutritionistId, n), gte(payments.receivedOn, from), lte(payments.receivedOn, to)));
  const [spent] = await db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(expenses).where(and(eq(expenses.nutritionistId, n), gte(expenses.paidOn, from), lte(expenses.paidOn, to)));
  const chargesList = await db.select().from(charges).where(eq(charges.nutritionistId, n)).orderBy(desc(charges.createdAt)).limit(50);
  const pays = await db.select().from(payments).where(eq(payments.nutritionistId, n));
  return {
    consultasRealizadas: done.c, valorCobradoCents: charged.s, valorRecebidoCents: received.s, despesasCents: spent.s,
    cobrancas: chargesList.map((c) => {
      const paid = pays.filter((p) => p.chargeId === c.id).reduce((s, p) => s + p.amountCents, 0);
      return { ...c, paidCents: paid, balanceCents: c.amountCents - paid };
    }),
  };
}

// ───── Questionário pré-consulta ─────
export async function createQuestionnaire(actor: Actor, name: string, questions: { id: string; label: string; type: "texto" | "numero" | "escolha"; options?: string[] }[]) {
  requireNutritionist(actor);
  const [row] = await db.insert(questionnaireTemplates).values({ ownerId: actor.id, name, questions }).returning();
  return row;
}
export async function sendQuestionnaire(actor: Actor, templateId: string, patientId: string) {
  requireStaff(actor);
  await assertPatientAccess(actor, patientId);
  const [row] = await db.insert(questionnaireResponses).values({ templateId, patientId }).returning();
  return row;
}
export async function answerQuestionnaire(actor: Actor, responseId: string, answers: Record<string, unknown>) {
  const r = await db.query.questionnaireResponses.findFirst({ where: eq(questionnaireResponses.id, responseId) });
  if (!r) throw new NotFound();
  await assertPatientAccess(actor, r.patientId, { patientMay: true });
  const [row] = await db.update(questionnaireResponses).set({ answers, status: "respondido", answeredAt: new Date() }).where(eq(questionnaireResponses.id, responseId)).returning();
  return row;
}
export async function listQuestionnaires(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  return db.select({ r: questionnaireResponses, t: questionnaireTemplates }).from(questionnaireResponses).innerJoin(questionnaireTemplates, eq(questionnaireTemplates.id, questionnaireResponses.templateId)).where(eq(questionnaireResponses.patientId, patientId));
}

// ───── Painel ─────
export async function dashboard(actor: Actor) {
  requireStaff(actor);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 864e5);
  const today = await listAppointments(actor, start, end);
  const recentDiary = actor.role === "nutritionist"
    ? await db.select({ e: diaryEntries, name: patients.fullName }).from(diaryEntries).innerJoin(patients, eq(patients.id, diaryEntries.patientId)).where(eq(patients.nutritionistId, actor.id)).orderBy(desc(diaryEntries.createdAt)).limit(8)
    : [];
  const recentMessages = await db.select({ m: messages, name: patients.fullName }).from(messages).innerJoin(patients, eq(patients.id, messages.patientId)).where(and(eq(patients.nutritionistId, actor.nutritionistId), ne(messages.authorId, actor.id))).orderBy(desc(messages.createdAt)).limit(8);
  return { today, recentDiary, recentMessages };
}

export async function auditTrail(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(auditLog).where(eq(auditLog.patientId, patientId)).orderBy(desc(auditLog.createdAt)).limit(200);
}
