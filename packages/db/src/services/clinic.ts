import { and, eq, gt, isNull, lt, ne, sql, gte, lte, desc } from "drizzle-orm";
import { maskCpf } from "@porcao/core";
import { db } from "../client";
import { appointments, charges, nutritionistSettings, services, patients, questionnaireTemplates, questionnaireResponses, auditLog } from "../schema";
import { normalizeProfessional } from "./settings";
import { decrypt } from "./security";
import { assertPatientAccess, audit, Conflict, Forbidden, Invalid, NotFound, renewAppAccess, requireNutritionist, requireStaff, type Actor } from "./context";

// ───── Agenda ─────
export async function listAppointments(actor: Actor, from: Date, to?: Date) {
  requireStaff(actor);
  return db.select({ a: appointments, patientName: patients.fullName }).from(appointments)
    .leftJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.nutritionistId, actor.nutritionistId), gte(appointments.startsAt, from), to ? lt(appointments.startsAt, to) : undefined))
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
    // Previsão de retorno nova já nasce como "Paciente avisado" (pedido do Jorge, 16/12)
    ...(kind === "previsao" && !ignoreId && (!a.status || a.status === "agendada") ? { status: "confirmada" as const } : {}),
  };
  let row;
  if (ignoreId) {
    [row] = await db.update(appointments).set(values).where(and(eq(appointments.id, ignoreId), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
    if (!row) throw new NotFound("Agendamento não encontrado");
  } else {
    [row] = await db.insert(appointments).values(values).returning();
  }
  if (row.kind === "consulta" && row.status === "realizada" && row.patientId) await renewAppAccess(row.patientId, row.startsAt);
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
  return db.select().from(appointments).where(and(eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.patientId, patientId))).orderBy(desc(appointments.startsAt)).limit(200);
}
export async function setAppointmentStatus(actor: Actor, id: string, status: AppointmentStatus) {
  requireStaff(actor);
  const [row] = await db.update(appointments).set({ status }).where(and(eq(appointments.id, id), eq(appointments.nutritionistId, actor.nutritionistId))).returning();
  if (!row) throw new NotFound();
  // Consulta realizada = nova consulta: reativa o acesso ao app com a mesma regra.
  if (status === "realizada" && row.kind === "consulta" && row.patientId) await renewAppAccess(row.patientId, row.startsAt);
  return row;
}
export async function nextAppointment(patientId: string) {
  return db.query.appointments.findFirst({ where: and(eq(appointments.patientId, patientId), gt(appointments.startsAt, new Date()), ne(appointments.status, "cancelada"), eq(appointments.allDay, false)), orderBy: appointments.startsAt });
}
/** App do paciente: próximo compromisso dele, consulta com horário ou previsão de retorno (só a data), a partir de hoje. */
export async function nextVisit(patientId: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()); // AAAA-MM-DD em Brasília
  const startOfToday = new Date(`${day}T00:00:00-03:00`);
  const rows = await db.select().from(appointments).where(and(eq(appointments.patientId, patientId), gt(appointments.startsAt, startOfToday), ne(appointments.status, "cancelada"))).orderBy(appointments.startsAt).limit(10);
  const now = Date.now();
  const r = rows.find((a) => (a.kind === "consulta" || a.kind === "retorno" ? a.startsAt.getTime() > now : a.kind === "previsao"));
  if (!r) return null;
  return { startsAt: r.startsAt.toISOString(), forecast: r.kind === "previsao" || r.allDay, modality: r.modality };
}
/** App do paciente: a próxima consulta marcada (com horário) e a próxima previsão de retorno, cada uma se houver. */
export async function nextVisits(patientId: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const startOfToday = new Date(`${day}T00:00:00-03:00`);
  const rows = await db.select().from(appointments).where(and(eq(appointments.patientId, patientId), gt(appointments.startsAt, startOfToday), ne(appointments.status, "cancelada"))).orderBy(appointments.startsAt).limit(20);
  const now = Date.now();
  const c = rows.find((a) => (a.kind === "consulta" || a.kind === "retorno") && !a.allDay && a.startsAt.getTime() > now);
  const f = rows.find((a) => a.kind === "previsao");
  return {
    appointment: c ? { startsAt: c.startsAt.toISOString(), modality: c.modality } : null,
    forecast: f ? { startsAt: f.startsAt.toISOString() } : null,
  };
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

// ───── Financeiro: lançamentos (receitas e despesas) separados por ano e mês ─────
function requireFinance(actor: Actor) {
  if (!actor.canSeeFinance) throw new Forbidden("Sem acesso ao financeiro");
}
export const PAYMENT_METHODS = ["pix", "dinheiro", "credito", "debito", "transferencia", "boleto", "outro"] as const;
export interface EntryInput {
  kind?: "receita" | "despesa"; patientId?: string | null; description: string; amountCents: number;
  entryDate: string; method?: string | null; paid?: boolean; sessionsIncluded?: number; notes?: string | null;
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

async function cleanEntry(actor: Actor, e: EntryInput) {
  const kind = e.kind === "despesa" ? "despesa" : "receita";
  const amountCents = Math.round(Number(e.amountCents));
  if (!(amountCents > 0)) throw new Invalid("Informe o valor");
  const description = (e.description ?? "").trim();
  if (!description) throw new Invalid("Informe a descrição");
  if (!ISO_DATE.test(e.entryDate ?? "") || Number.isNaN(new Date(e.entryDate + "T12:00").getTime())) throw new Invalid("Data inválida");
  const method = e.method && (PAYMENT_METHODS as readonly string[]).includes(e.method) ? e.method : null;
  const patientId = e.patientId || null;
  if (patientId) await assertPatientAccess(actor, patientId);
  return {
    kind, patientId, description: description.slice(0, 300), amountCents, entryDate: e.entryDate, method, paid: e.paid !== false,
    sessionsIncluded: Math.max(1, Math.round(Number(e.sessionsIncluded) || 1)), notes: e.notes?.trim() || null,
  } as const;
}
async function ownEntry(actor: Actor, id: string) {
  const c = await db.query.charges.findFirst({ where: and(eq(charges.id, id), eq(charges.nutritionistId, actor.nutritionistId), isNull(charges.deletedAt)) });
  if (!c) throw new NotFound("Lançamento não encontrado");
  return c;
}

export async function createEntry(actor: Actor, e: EntryInput) {
  requireFinance(actor);
  const v = await cleanEntry(actor, e);
  const [row] = await db.insert(charges).values({ ...v, nutritionistId: actor.nutritionistId }).returning();
  return row;
}
export async function updateEntry(actor: Actor, id: string, e: EntryInput) {
  requireFinance(actor);
  await ownEntry(actor, id);
  const v = await cleanEntry(actor, e);
  const [row] = await db.update(charges).set(v).where(eq(charges.id, id)).returning();
  return row;
}
/** Exclusão lógica: o lançamento some do financeiro (e dos totais), mas fica no banco. */
export async function deleteEntry(actor: Actor, id: string) {
  requireFinance(actor);
  await ownEntry(actor, id);
  await db.update(charges).set({ deletedAt: new Date() }).where(eq(charges.id, id));
  await audit(actor, "delete", "charge", id);
  return { ok: true };
}

const entryCols = { c: charges, patientName: patients.fullName, cpfEncrypted: patients.cpfEncrypted, mobile: patients.mobile, email: patients.email };
type EntryJoin = { c: typeof charges.$inferSelect; patientName: string | null; cpfEncrypted: string | null; mobile: string | null; email: string | null };
const publicEntry = ({ c, patientName, cpfEncrypted, mobile, email }: EntryJoin) => ({
  id: c.id, kind: c.kind, patientId: c.patientId, patientName, patientCpfMasked: cpfEncrypted ? maskCpf(decrypt(cpfEncrypted)) : null,
  patientMobile: mobile, patientEmail: email, description: c.description, amountCents: c.amountCents, entryDate: c.entryDate,
  method: c.method, paid: c.paid, sessionsIncluded: c.sessionsIncluded, notes: c.notes, receiptNumber: c.receiptNumber, createdAt: c.createdAt,
});
export type FinanceEntry = ReturnType<typeof publicEntry>;

export interface MonthTotals { receitasCents: number; recebidoCents: number; aReceberCents: number; despesasCents: number; saldoCents: number; lancamentos: number }
export function sumEntries(list: Pick<FinanceEntry, "kind" | "amountCents" | "paid">[]): MonthTotals {
  const t: MonthTotals = { receitasCents: 0, recebidoCents: 0, aReceberCents: 0, despesasCents: 0, saldoCents: 0, lancamentos: list.length };
  for (const e of list) {
    if (e.kind === "despesa") t.despesasCents += e.amountCents;
    else { t.receitasCents += e.amountCents; if (e.paid) t.recebidoCents += e.amountCents; else t.aReceberCents += e.amountCents; }
  }
  t.saldoCents = t.recebidoCents - t.despesasCents;
  return t;
}

/** Controle anual: lançamentos do ano (consultório e pacientes juntos), total do ano e de cada mês. */
export async function financeYear(actor: Actor, year: number, opts: { fullCpf?: boolean } = {}) {
  requireFinance(actor);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Invalid("Ano inválido");
  const rows = await db.select(entryCols).from(charges).leftJoin(patients, eq(patients.id, charges.patientId))
    .where(and(eq(charges.nutritionistId, actor.nutritionistId), isNull(charges.deletedAt), gte(charges.entryDate, `${year}-01-01`), lte(charges.entryDate, `${year}-12-31`)))
    .orderBy(desc(charges.entryDate), desc(charges.createdAt));
  const entries = rows.map((r) => ({ ...publicEntry(r), patientCpf: opts.fullCpf && r.cpfEncrypted ? decrypt(r.cpfEncrypted) : null }));
  if (opts.fullCpf) await audit(actor, "export_finance", "finance", String(year));
  const months = Array.from({ length: 12 }, (_, i) => sumEntries(entries.filter((e) => Number(e.entryDate.slice(5, 7)) === i + 1)));
  const [{ anos }] = await db.select({ anos: sql<number[]>`coalesce(array_agg(distinct extract(year from entry_date)::int order by extract(year from entry_date)::int), '{}')` })
    .from(charges).where(and(eq(charges.nutritionistId, actor.nutritionistId), isNull(charges.deletedAt)));
  return { year, years: [...new Set([...(anos ?? []), year, new Date().getFullYear()])].sort((a, b) => b - a), total: sumEntries(entries), months, entries };
}

/** Financeiro de um paciente: lançamentos dele, totais e CPF (mascarado). */
export async function patientFinance(actor: Actor, patientId: string) {
  requireFinance(actor);
  const p = await assertPatientAccess(actor, patientId);
  const rows = await db.select(entryCols).from(charges).leftJoin(patients, eq(patients.id, charges.patientId))
    .where(and(eq(charges.nutritionistId, actor.nutritionistId), eq(charges.patientId, patientId), isNull(charges.deletedAt)))
    .orderBy(desc(charges.entryDate), desc(charges.createdAt));
  const entries = rows.map(publicEntry);
  return { cpfMasked: p.cpfEncrypted ? maskCpf(decrypt(p.cpfEncrypted)) : null, total: sumEntries(entries), entries };
}

/** Dados do recibo. Dá o número na primeira vez; o CPF completo vai só no recibo (fica na auditoria). */
export async function receiptData(actor: Actor, id: string) {
  requireFinance(actor);
  let c = await ownEntry(actor, id);
  if (c.kind !== "receita") throw new Invalid("Recibo só para receitas");
  if (c.receiptNumber == null) {
    const [row] = await db.update(charges).set({
      receiptNumber: sql`(select coalesce(max(receipt_number), 0) + 1 from charges where nutritionist_id = ${actor.nutritionistId})`,
    }).where(and(eq(charges.id, id), isNull(charges.receiptNumber))).returning();
    c = row ?? (await ownEntry(actor, id));
  }
  const p = c.patientId ? await db.query.patients.findFirst({ where: eq(patients.id, c.patientId) }) : null;
  if (p) await audit(actor, "receipt", "charge", id, p.id);
  const s = await db.query.nutritionistSettings.findFirst({ where: eq(nutritionistSettings.userId, actor.nutritionistId) });
  return {
    number: c.receiptNumber!, description: c.description, amountCents: c.amountCents, entryDate: c.entryDate, method: c.method, paid: c.paid,
    sessionsIncluded: c.sessionsIncluded, payerName: p?.fullName ?? null, payerCpf: p?.cpfEncrypted ? decrypt(p.cpfEncrypted) : null,
    payerMobile: p?.mobile ?? null, payerEmail: p?.email ?? null, professional: normalizeProfessional(s?.professional),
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
const dayInSaoPaulo = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
const addDaysIso = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Previsões de retorno ainda sem consulta marcada nos 7 dias a partir de `week` (AAAA-MM-DD, domingo). */
export async function weekForecasts(actor: Actor, week: string) {
  requireStaff(actor);
  if (!ISO_DATE.test(week) || Number.isNaN(Date.parse(`${week}T12:00:00Z`))) throw new Invalid("Semana inválida");
  return db.select({ a: appointments, patientName: patients.fullName, mobile: patients.mobile }).from(appointments)
    .leftJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.kind, "previsao"), ne(appointments.status, "realizada"), ne(appointments.status, "cancelada"), gte(appointments.startsAt, new Date(`${week}T00:00:00-03:00`)), lt(appointments.startsAt, new Date(`${addDaysIso(week, 7)}T00:00:00-03:00`))))
    .orderBy(appointments.startsAt);
}

export async function dashboard(actor: Actor) {
  requireStaff(actor);
  // "Hoje" no fuso do consultório (o servidor roda em UTC)
  const start = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())}T00:00:00-03:00`);
  // Todas as marcações com horário (Consulta e Livre) de hoje em diante, sem limite (pedido do Jorge, 29/12)
  const today = (await listAppointments(actor, start)).filter((r) => !r.a.allDay);
  const todayKey = dayInSaoPaulo(new Date());
  const week = addDaysIso(todayKey, -new Date(`${todayKey}T12:00:00Z`).getUTCDay()); // domingo, como na Agenda
  const forecasts = await weekForecasts(actor, week);
  // Aniversariantes do mês (pedido do Jorge, 17/12), no fuso do consultório
  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const month = Number(ym.slice(5, 7));
  const birthdays = (await db.select({ id: patients.id, fullName: patients.fullName, birthDate: patients.birthDate, mobile: patients.mobile }).from(patients)
    .where(and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.archived, false), isNull(patients.deletedAt), sql`extract(month from ${patients.birthDate}) = ${month}`)))
    .map((p) => ({ ...p, day: Number(p.birthDate!.slice(8, 10)), turns: Number(ym.slice(0, 4)) - Number(p.birthDate!.slice(0, 4)) }))
    .sort((a, b) => a.day - b.day || a.fullName.localeCompare(b.fullName, "pt-BR"));
  return { today, week, forecasts, birthdays, todayDay: Number(ym.slice(8, 10)), month };
}

export async function auditTrail(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(auditLog).where(eq(auditLog.patientId, patientId)).orderBy(desc(auditLog.createdAt)).limit(200);
}
