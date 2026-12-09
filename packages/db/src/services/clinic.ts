import { and, asc, eq, gt, inArray, lt, ne, sql, gte, lte, desc } from "drizzle-orm";
import { db } from "../client";
import { appointments, charges, expenses, payments, services, patients, questionnaireTemplates, questionnaireResponses, auditLog } from "../schema";
import { assertPatientAccess, Conflict, Forbidden, Invalid, NotFound, requireNutritionist, requireStaff, type Actor } from "./context";

// ───── Agenda ─────
export async function listAppointments(actor: Actor, from: Date, to: Date) {
  requireStaff(actor);
  return db.select({ a: appointments, patientName: patients.fullName }).from(appointments)
    .leftJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.nutritionistId, actor.nutritionistId), gte(appointments.startsAt, from), lt(appointments.startsAt, to)))
    .orderBy(appointments.startsAt);
}

export type AppointmentKind = "consulta" | "previsao" | "livre" | "retorno" | "bloqueio";
export type AppointmentStatus = "agendada" | "confirmada" | "realizada" | "cancelada" | "faltou";
export interface AppointmentInput {
  patientId?: string | null; serviceId?: string | null; kind: AppointmentKind; startsAt: Date; durationMin?: number;
  modality?: string; notes?: string | null; status?: AppointmentStatus;
  /** Ao transformar uma previsão de retorno em consulta: a previsão fica marcada como concluída. */
  fromForecastId?: string | null;
}

/**
 * Agenda com três tipos: consulta (paciente cadastrado), previsão de retorno (só a data, não ocupa
 * horário) e livre (texto livre, ex.: paciente novo sem cadastro). Consultas e livres não podem se sobrepor.
 */
export async function schedule(actor: Actor, a: AppointmentInput, ignoreId?: string) {
  requireStaff(actor);
  const kind = a.kind;
  if (!["consulta", "previsao", "livre", "retorno", "bloqueio"].includes(kind)) throw new Invalid("Tipo de agendamento inválido");
  const needsPatient = kind === "consulta" || kind === "previsao" || kind === "retorno";
  if (needsPatient && !a.patientId) throw new Invalid(kind === "previsao" ? "Escolha o paciente da previsão de retorno" : "Escolha o paciente (para quem não tem cadastro, use “Livre”)");
  if (kind === "livre" && !a.notes?.trim()) throw new Invalid("Escreva o nome ou o motivo no agendamento livre");
  if (!(a.startsAt instanceof Date) || Number.isNaN(a.startsAt.getTime())) throw new Invalid("Data inválida");
  const patientId = needsPatient ? a.patientId! : null;
  if (patientId) await assertPatientAccess(actor, patientId);
  const allDay = kind === "previsao";
  // Previsão guarda só o dia (meio-dia de Brasília, para não virar o dia em nenhum fuso).
  const startsAt = allDay ? new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(a.startsAt)}T12:00:00-03:00`) : a.startsAt;
  const durationMin = allDay ? 0 : Math.max(5, Number(a.durationMin) || 60);
  const endsAt = new Date(startsAt.getTime() + durationMin * 60000);
  if (!allDay && a.status !== "cancelada") {
    const clash = await db.query.appointments.findFirst({
      where: and(eq(appointments.nutritionistId, actor.nutritionistId), ne(appointments.status, "cancelada"), eq(appointments.allDay, false), lt(appointments.startsAt, endsAt), gt(appointments.endsAt, startsAt), ignoreId ? ne(appointments.id, ignoreId) : undefined),
    });
    if (clash) throw new Conflict("Horário já ocupado", { clashId: clash.id });
  }
  const values = {
    nutritionistId: actor.nutritionistId, patientId, serviceId: a.serviceId ?? null, kind, allDay, startsAt, endsAt,
    modality: allDay ? "presencial" : a.modality ?? "presencial", notes: a.notes?.trim() || null,
    videoRoom: !allDay && a.modality === "online" ? crypto.randomUUID() : null,
    ...(a.status ? { status: a.status } : {}),
  };
  let row;
  if (ignoreId) {
    [row] = await db.update(appointments).set(values).where(and(eq(appointments.id, ignoreId), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
    if (!row) throw new NotFound("Agendamento não encontrado");
  } else {
    [row] = await db.insert(appointments).values(values).returning();
  }
  if (a.fromForecastId) await db.update(appointments).set({ status: "realizada" }).where(and(eq(appointments.id, a.fromForecastId), eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.kind, "previsao")));
  return row;
}

export async function deleteAppointment(actor: Actor, id: string) {
  requireStaff(actor);
  const [row] = await db.delete(appointments).where(and(eq(appointments.id, id), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
  if (!row) throw new NotFound("Agendamento não encontrado");
  return { ok: true };
}

/** Agendamentos de um paciente (para a ficha): próximos primeiro, depois os passados recentes. */
export async function patientAppointments(actor: Actor, patientId: string) {
  requireStaff(actor);
  await assertPatientAccess(actor, patientId);
  return db.select().from(appointments).where(and(eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.patientId, patientId))).orderBy(desc(appointments.startsAt)).limit(30);
}
export async function setAppointmentStatus(actor: Actor, id: string, status: AppointmentStatus) {
  requireStaff(actor);
  const [row] = await db.update(appointments).set({ status }).where(and(eq(appointments.id, id), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
  if (!row) throw new NotFound();
  return row;
}
export async function nextAppointment(patientId: string) {
  return db.query.appointments.findFirst({ where: and(eq(appointments.patientId, patientId), gt(appointments.startsAt, new Date()), ne(appointments.status, "cancelada"), eq(appointments.allDay, false)), orderBy: appointments.startsAt });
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
  if (!c.description?.trim()) throw new Invalid("Informe a descrição");
  if (c.patientId) await assertPatientAccess(actor, c.patientId);
  const [row] = await db.insert(charges).values({ ...c, nutritionistId: actor.nutritionistId, sessionsIncluded: c.sessionsIncluded ?? 1 }).returning();
  return row;
}
export async function registerPayment(actor: Actor, p: { chargeId?: string | null; amountCents: number; method: string; receivedOn: string }) {
  requireFinance(actor);
  if (!Number.isFinite(p.amountCents) || p.amountCents === 0) throw new Invalid("Valor inválido");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.receivedOn ?? "")) throw new Invalid("Data inválida");
  if (p.chargeId) {
    const c = await db.query.charges.findFirst({ where: and(eq(charges.id, p.chargeId), eq(charges.nutritionistId, actor.nutritionistId)) });
    if (!c) throw new NotFound();
  }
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
  const [[done], [charged], [received], [spent]] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(appointments).where(and(eq(appointments.nutritionistId, n), eq(appointments.status, "realizada"), gte(appointments.startsAt, new Date(from)), lte(appointments.startsAt, new Date(to + "T23:59:59")))),
    db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(charges).where(and(eq(charges.nutritionistId, n), gte(charges.createdAt, new Date(from)), lte(charges.createdAt, new Date(to + "T23:59:59")))),
    db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(payments).where(and(eq(payments.nutritionistId, n), gte(payments.receivedOn, from), lte(payments.receivedOn, to))),
    db.select({ s: sql<number>`coalesce(sum(amount_cents),0)::int` }).from(expenses).where(and(eq(expenses.nutritionistId, n), gte(expenses.paidOn, from), lte(expenses.paidOn, to))),
  ]);
  const [chargesList, pays] = await Promise.all([
    db.select({ c: charges, patientName: patients.fullName }).from(charges).leftJoin(patients, eq(patients.id, charges.patientId)).where(eq(charges.nutritionistId, n)).orderBy(desc(charges.createdAt)).limit(100),
    db.select().from(payments).where(eq(payments.nutritionistId, n)),
  ]);
  return {
    consultasRealizadas: done.c, valorCobradoCents: charged.s, valorRecebidoCents: received.s, despesasCents: spent.s,
    cobrancas: chargesList.map(({ c, patientName }) => {
      const ps = pays.filter((p) => p.chargeId === c.id);
      const paid = ps.reduce((s, p) => s + p.amountCents, 0);
      return { ...c, patientName, payments: ps, paidCents: paid, balanceCents: c.amountCents - paid };
    }),
  };
}

/** Financeiro de um paciente: cobranças (com pagamentos de cada uma) e totais. */
export async function patientFinance(actor: Actor, patientId: string) {
  requireFinance(actor);
  await assertPatientAccess(actor, patientId);
  const list = await db.select().from(charges).where(and(eq(charges.nutritionistId, actor.nutritionistId), eq(charges.patientId, patientId))).orderBy(desc(charges.createdAt));
  const ids = list.map((c) => c.id);
  const pays = ids.length ? await db.select().from(payments).where(inArray(payments.chargeId, ids)).orderBy(asc(payments.receivedOn), asc(payments.createdAt)) : [];
  const cobrancas = list.map((c) => {
    const ps = pays.filter((p) => p.chargeId === c.id);
    const paid = ps.reduce((s, p) => s + p.amountCents, 0);
    return { ...c, payments: ps, paidCents: paid, balanceCents: c.amountCents - paid };
  });
  const sum = (k: "amountCents" | "paidCents" | "balanceCents") => cobrancas.reduce((s, c) => s + Math.max(0, c[k]), 0);
  return { cobradoCents: sum("amountCents"), recebidoCents: cobrancas.reduce((s, c) => s + c.paidCents, 0), emAbertoCents: sum("balanceCents"), cobrancas };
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
  // "Hoje" no fuso do consultório (o servidor roda em UTC)
  const start = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())}T00:00:00-03:00`);
  // Todas as marcações com horário (Consulta e Livre) de hoje até 14 dias à frente
  const end = new Date(start.getTime() + 15 * 864e5);
  const today = (await listAppointments(actor, start, end)).filter((r) => !r.a.allDay).slice(0, 40);
  // Previsões de retorno da semana (de 7 dias atrás a 7 dias à frente) ainda sem consulta marcada
  const forecasts = await db.select({ a: appointments, patientName: patients.fullName, mobile: patients.mobile }).from(appointments)
    .leftJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.kind, "previsao"), ne(appointments.status, "realizada"), ne(appointments.status, "cancelada"), gte(appointments.startsAt, new Date(start.getTime() - 7 * 864e5)), lt(appointments.startsAt, new Date(start.getTime() + 8 * 864e5))))
    .orderBy(appointments.startsAt);
  return { today, forecasts };
}

export async function auditTrail(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(auditLog).where(eq(auditLog.patientId, patientId)).orderBy(desc(auditLog.createdAt)).limit(200);
}
