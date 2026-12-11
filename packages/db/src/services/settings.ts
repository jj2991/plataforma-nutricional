import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../client";
import { nutritionistSettings, patients, serviceLocations } from "../schema";
import { Forbidden, Invalid, NotFound, type Actor } from "./context";

/** Configuração da agenda do nutricionista (vale também para a secretária dele). */
export interface AgendaSettings {
  startHour: number; // primeira hora da grade (0–23)
  endHour: number; // hora em que a grade termina (1–24)
  days: number[]; // dias de atendimento, 0 = domingo
  colors: { consulta: string; previsao: string; livre: string };
}

export const AGENDA_DEFAULTS: AgendaSettings = {
  startHour: 9,
  endHour: 21,
  days: [0, 1, 2, 3, 4, 5, 6],
  colors: { consulta: "#0ea5e9", previsao: "#8b5cf6", livre: "#94a3b8" },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function normalizeAgenda(raw: Partial<AgendaSettings> | null | undefined): AgendaSettings {
  const r = raw ?? {};
  const c = (r.colors ?? {}) as Partial<AgendaSettings["colors"]>;
  const pick = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
  const start = Number.isInteger(r.startHour) && r.startHour! >= 0 && r.startHour! <= 23 ? r.startHour! : AGENDA_DEFAULTS.startHour;
  const end = Number.isInteger(r.endHour) && r.endHour! > start && r.endHour! <= 24 ? r.endHour! : Math.max(start + 1, AGENDA_DEFAULTS.endHour);
  const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : AGENDA_DEFAULTS.days;
  return {
    startHour: start,
    endHour: Math.min(24, end),
    days: days.length ? days : AGENDA_DEFAULTS.days,
    colors: { consulta: pick(c.consulta, AGENDA_DEFAULTS.colors.consulta), previsao: pick(c.previsao, AGENDA_DEFAULTS.colors.previsao), livre: pick(c.livre, AGENDA_DEFAULTS.colors.livre) },
  };
}

export async function agendaSettings(actor: Actor): Promise<AgendaSettings> {
  if (actor.role === "patient") throw new Forbidden();
  const row = await db.query.nutritionistSettings.findFirst({ where: eq(nutritionistSettings.userId, actor.nutritionistId) });
  return normalizeAgenda(row?.agenda);
}

export async function saveAgendaSettings(actor: Actor, input: Partial<AgendaSettings>): Promise<AgendaSettings> {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista altera a configuração da agenda");
  if (input.startHour != null && input.endHour != null && Number(input.endHour) <= Number(input.startHour)) throw new Invalid("O fim do atendimento precisa ser depois do início");
  if (Array.isArray(input.days) && input.days.length === 0) throw new Invalid("Escolha ao menos um dia de atendimento");
  const agenda = normalizeAgenda({ ...(await agendaSettings(actor)), ...input, colors: { ...(await agendaSettings(actor)).colors, ...(input.colors ?? {}) } });
  await db.insert(nutritionistSettings).values({ userId: actor.id, agenda }).onConflictDoUpdate({ target: nutritionistSettings.userId, set: { agenda } });
  return agenda;
}

// ───── Locais de atendimento ─────
export async function listLocations(actor: Actor) {
  if (actor.role === "patient") throw new Forbidden();
  const rows = await db.select({ id: serviceLocations.id, name: serviceLocations.name, patients: sql<number>`(select count(*)::int from patients p where p.location_id = "service_locations"."id" and p.deleted_at is null)` })
    .from(serviceLocations).where(and(eq(serviceLocations.nutritionistId, actor.nutritionistId), isNull(serviceLocations.deletedAt))).orderBy(serviceLocations.name);
  return rows;
}

function cleanName(name: unknown) {
  const n = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (n.length < 2) throw new Invalid("Informe o nome do local");
  if (n.length > 120) throw new Invalid("Nome muito longo");
  return n;
}

async function ownLocation(actor: Actor, id: string) {
  const l = await db.query.serviceLocations.findFirst({ where: and(eq(serviceLocations.id, id), eq(serviceLocations.nutritionistId, actor.nutritionistId), isNull(serviceLocations.deletedAt)) });
  if (!l) throw new NotFound("Local não encontrado");
  return l;
}

/** Confere que o local é do nutricionista; devolve null para "sem local". */
export async function resolveLocationId(actor: Actor, id: string | null | undefined) {
  if (!id) return null;
  return (await ownLocation(actor, id)).id;
}

export async function createLocation(actor: Actor, name: unknown) {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista cadastra locais de atendimento");
  const n = cleanName(name);
  const [l] = await db.insert(serviceLocations).values({ nutritionistId: actor.nutritionistId, name: n }).returning();
  return { id: l.id, name: l.name, patients: 0 };
}

export async function renameLocation(actor: Actor, id: string, name: unknown) {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista altera locais de atendimento");
  await ownLocation(actor, id);
  await db.update(serviceLocations).set({ name: cleanName(name) }).where(eq(serviceLocations.id, id));
}

/** Exclusão lógica: o local some das listas e os pacientes dele ficam "sem local". */
export async function deleteLocation(actor: Actor, id: string) {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista exclui locais de atendimento");
  await ownLocation(actor, id);
  await db.update(patients).set({ locationId: null }).where(eq(patients.locationId, id));
  await db.update(serviceLocations).set({ deletedAt: new Date() }).where(eq(serviceLocations.id, id));
}

// ───── Dados profissionais (entram no recibo) ─────
export interface ProfessionalData { fullName: string; crn: string; cpf: string; phone: string; address: string; city: string; email: string; instagram: string }
const PRO_KEYS: (keyof ProfessionalData)[] = ["fullName", "crn", "cpf", "phone", "address", "city", "email", "instagram"];

export function normalizeProfessional(raw: Partial<ProfessionalData> | null | undefined): ProfessionalData {
  const out = {} as ProfessionalData;
  for (const k of PRO_KEYS) {
    const v = raw?.[k];
    out[k] = typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 300) : "";
  }
  return out;
}

export async function professionalData(actor: Actor): Promise<ProfessionalData> {
  if (actor.role === "patient") throw new Forbidden();
  const row = await db.query.nutritionistSettings.findFirst({ where: eq(nutritionistSettings.userId, actor.nutritionistId) });
  return normalizeProfessional(row?.professional);
}

/** Dados profissionais do dono do paciente (PDF do plano enviado por link, sem usuário logado). */
export async function professionalDataOf(nutritionistId: string): Promise<ProfessionalData> {
  const row = await db.query.nutritionistSettings.findFirst({ where: eq(nutritionistSettings.userId, nutritionistId) });
  return normalizeProfessional(row?.professional);
}

export async function saveProfessionalData(actor: Actor, input: Partial<ProfessionalData>): Promise<ProfessionalData> {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista altera os dados profissionais");
  const professional = normalizeProfessional(input);
  const cpf = professional.cpf.replace(/\D/g, "");
  if (cpf && cpf.length !== 11) throw new Invalid("CPF deve ter 11 dígitos");
  if (cpf) professional.cpf = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
  await db.insert(nutritionistSettings).values({ userId: actor.id, professional }).onConflictDoUpdate({ target: nutritionistSettings.userId, set: { professional } });
  return professional;
}
