import { and, desc, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { db, type DB } from "../client";
import { appointments, auditLog, patients, users } from "../schema";

export type Role = "nutritionist" | "patient" | "secretary";
export interface Actor {
  id: string;
  role: Role;
  name: string;
  email: string;
  nutritionistId: string; // para nutricionista = o próprio id
  canSeeFinance: boolean;
  patientId?: string | null;
}

export class Forbidden extends Error {
  status = 403;
  constructor(msg = "Acesso negado") { super(msg); }
}
export class NotFound extends Error {
  status = 404;
  constructor(msg = "Não encontrado") { super(msg); }
}
export class Conflict extends Error {
  status = 409;
  constructor(msg: string, public data?: unknown) { super(msg); }
}
export class Invalid extends Error {
  status = 422;
  constructor(msg: string, public issues?: unknown) { super(msg); }
}

export async function actorFromUser(userId: string, d: DB = db): Promise<Actor | null> {
  const u = await d.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || !u.active) return null;
  let patientId: string | null = null;
  if (u.role === "patient") {
    const p = await d.query.patients.findFirst({ where: and(eq(patients.userId, u.id), eq(patients.archived, false)) });
    if (!p) return null; // paciente arquivado perde o acesso
    if (!(await appAccessState(p, d)).active) return null; // acesso ao app desativado (manual ou automático)
    patientId = p.id;
  }
  return {
    id: u.id,
    role: u.role,
    name: u.name,
    email: u.email,
    nutritionistId: u.role === "nutritionist" ? u.id : u.nutritionistId!,
    canSeeFinance: u.role === "nutritionist" || u.canSeeFinance,
    patientId,
  };
}

/** Dados clínicos: só o nutricionista dono, ou o próprio paciente (quando permitido). */
export async function assertPatientAccess(actor: Actor, patientId: string, opts: { clinical?: boolean; patientMay?: boolean } = {}) {
  const p = await db.query.patients.findFirst({ where: eq(patients.id, patientId) });
  if (!p || p.deletedAt) throw new NotFound("Paciente não encontrado");
  if (actor.role === "nutritionist" && p.nutritionistId === actor.id) return p;
  if (actor.role === "secretary" && p.nutritionistId === actor.nutritionistId && !opts.clinical) return p;
  if (actor.role === "patient" && opts.patientMay && actor.patientId === p.id) return p;
  throw new Forbidden();
}

export function requireNutritionist(actor: Actor) {
  if (actor.role !== "nutritionist") throw new Forbidden("Apenas o nutricionista pode fazer isso");
}
export function requireStaff(actor: Actor) {
  if (actor.role === "patient") throw new Forbidden();
}

export async function audit(actor: Actor | null, action: string, entity: string, entityId?: string | null, patientId?: string | null, details: Record<string, unknown> = {}) {
  await db.insert(auditLog).values({ actorId: actor?.id ?? null, action, entity, entityId: entityId ?? null, patientId: patientId ?? null, details });
}

// ───── Acesso do paciente ao aplicativo ─────
export type AppAccessRule = { mode: "manual" | "dias" | "apos_previsao"; days: number };
export interface AppAccessState {
  enabled: boolean; rule: AppAccessRule; from: string | null;
  /** quando o acesso deixa (ou deixou) de valer pela regra automática; null = sem data */
  expiresAt: string | null;
  /** data da última previsão de retorno usada na regra "apos_previsao" */
  forecastDate: string | null;
  active: boolean;
}
const DAY = 864e5;
/** Fim do dia (Brasília) de uma data: o acesso vale até 23h59 do último dia. */
function endOfDaySP(d: Date) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  return new Date(`${ymd}T23:59:59-03:00`);
}
export async function appAccessState(p: typeof patients.$inferSelect, d: DB = db): Promise<AppAccessState> {
  const rule: AppAccessRule = p.appAccessRule ?? { mode: "manual", days: 30 };
  let expires: Date | null = null; let forecastDate: string | null = null;
  if (rule.mode === "dias") {
    const from = p.appAccessFrom ?? p.createdAt;
    expires = endOfDaySP(new Date(from.getTime() + rule.days * DAY));
  } else if (rule.mode === "apos_previsao") {
    const f = await d.query.appointments.findFirst({
      where: and(eq(appointments.patientId, p.id), eq(appointments.kind, "previsao"), ne(appointments.status, "cancelada")),
      orderBy: desc(appointments.startsAt),
    });
    if (f) { forecastDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(f.startsAt); expires = endOfDaySP(new Date(f.startsAt.getTime() + rule.days * DAY)); }
    // Reativado (nova consulta ou à mão) depois da previsão: vale X dias a partir da reativação,
    // até a próxima previsão ser marcada.
    if (expires && p.appAccessFrom) { const own = endOfDaySP(new Date(p.appAccessFrom.getTime() + rule.days * DAY)); if (own > expires) expires = own; }
  }
  const active = p.appAccessEnabled && (!expires || expires.getTime() > Date.now());
  return { enabled: p.appAccessEnabled, rule, from: p.appAccessFrom?.toISOString() ?? null, expiresAt: expires?.toISOString() ?? null, forecastDate, active };
}
/**
 * Nova consulta: reativa o acesso ao app e recomeça a contagem, mantendo a mesma regra de
 * desativação marcada por último. Só para consultas de hoje em diante (lançar dado antigo não reativa).
 */
export async function renewAppAccess(patientId: string, date?: string | Date) {
  // Resumo novo no dia de uma consulta marcada = consulta realizada (pedido do Jorge, 16/12)
  if (date) await markConsultationDone(patientId, date);
  if (date) {
    const ymd = typeof date === "string" ? date.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    if (ymd < today) return;
  }
  await db.update(patients).set({ appAccessEnabled: true, appAccessFrom: new Date() }).where(eq(patients.id, patientId));
}

/**
 * Marca como "realizada" a consulta do paciente agendada para esse dia (não cancelada), quando nasce um
 * registro novo do Resumo nessa data: anamnese, avaliação, gasto energético, plano ou texto do dia.
 */
export async function markConsultationDone(patientId: string, date: string | Date) {
  const ymd = typeof date === "string" ? date.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return;
  const from = new Date(`${ymd}T00:00:00-03:00`), to = new Date(from.getTime() + 864e5);
  await db.update(appointments).set({ status: "realizada" }).where(and(
    eq(appointments.patientId, patientId), inArray(appointments.kind, ["consulta", "retorno"]),
    inArray(appointments.status, ["agendada", "confirmada"]), gte(appointments.startsAt, from), lt(appointments.startsAt, to),
  ));
}
