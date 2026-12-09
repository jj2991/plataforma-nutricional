import { eq } from "drizzle-orm";
import { db } from "../client";
import { nutritionistSettings } from "../schema";
import { Forbidden, Invalid, type Actor } from "./context";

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
