import { and, eq } from "drizzle-orm";
import { db, type DB } from "../client";
import { auditLog, patients, users } from "../schema";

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
