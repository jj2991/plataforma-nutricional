import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "../client";
import { diaryComments, diaryEntries, messages, waterLogs, reminders, records } from "../schema";
import { assertPatientAccess, Forbidden, Invalid, NotFound, type Actor } from "./context";
import { versionForDate } from "./plans";

export async function createEntry(actor: Actor, patientId: string, e: { date: string; time: string; slotId?: string | null; slotLabel?: string | null; offPlan?: boolean; text?: string; photoFileId?: string | null; hunger?: number | null; satiety?: number | null; symptoms?: string | null }) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !/^\d{2}:\d{2}$/.test(e.time)) throw new Invalid("Data ou horário inválido");
  const version = await versionForDate(patientId, e.date);
  const [row] = await db.insert(diaryEntries).values({
    patientId, planVersionId: version?.id ?? null, date: e.date, time: e.time, slotId: e.slotId ?? null, slotLabel: e.slotLabel ?? null,
    offPlan: e.offPlan ?? !e.slotId, text: e.text ?? "", photoFileId: e.photoFileId ?? null, hunger: e.hunger ?? null, satiety: e.satiety ?? null, symptoms: e.symptoms ?? null,
  }).returning();
  return row;
}

export async function listEntries(actor: Actor, patientId: string, sinceDate?: string) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  const entries = await db.select().from(diaryEntries)
    .where(and(eq(diaryEntries.patientId, patientId), sinceDate ? gte(diaryEntries.date, sinceDate) : undefined))
    .orderBy(desc(diaryEntries.date), desc(diaryEntries.time));
  const comments = entries.length
    ? await db.select().from(diaryComments).where(sql`${diaryComments.entryId} in ${entries.map((e) => e.id)}`).orderBy(diaryComments.createdAt)
    : [];
  return entries.map((e) => ({ ...e, comments: comments.filter((c) => c.entryId === e.id) }));
}

/** Comentário do profissional fica junto ao registro que o originou. */
export async function commentEntry(actor: Actor, entryId: string, text: string) {
  const e = await db.query.diaryEntries.findFirst({ where: eq(diaryEntries.id, entryId) });
  if (!e) throw new NotFound();
  await assertPatientAccess(actor, e.patientId, { patientMay: true });
  if (actor.role === "secretary") throw new Forbidden();
  if (!text.trim()) throw new Invalid("Escreva o comentário");
  const [c] = await db.insert(diaryComments).values({ entryId, authorId: actor.id, text: text.trim() }).returning();
  return c;
}

export async function logWater(actor: Actor, patientId: string, date: string, ml: number) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  if (!(ml > 0 && ml <= 3000)) throw new Invalid("Quantidade inválida");
  await db.insert(waterLogs).values({ patientId, date, ml });
  const [{ total }] = await db.select({ total: sql<number>`coalesce(sum(${waterLogs.ml}),0)::int` }).from(waterLogs).where(and(eq(waterLogs.patientId, patientId), eq(waterLogs.date, date)));
  return total;
}
export async function waterToday(patientId: string, date: string) {
  const [{ total }] = await db.select({ total: sql<number>`coalesce(sum(${waterLogs.ml}),0)::int` }).from(waterLogs).where(and(eq(waterLogs.patientId, patientId), eq(waterLogs.date, date)));
  return total;
}

export async function listReminders(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  return db.select().from(reminders).where(eq(reminders.patientId, patientId)).orderBy(reminders.time);
}
export async function saveReminder(actor: Actor, patientId: string, r: { kind: string; time: string; label: string; active?: boolean }) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  const [row] = await db.insert(reminders).values({ patientId, ...r }).returning();
  return row;
}

// ───── Chat ─────
export async function sendMessage(actor: Actor, patientId: string, text: string, fileId?: string | null) {
  await assertPatientAccess(actor, patientId, { patientMay: true, clinical: false });
  if (!text.trim() && !fileId) throw new Invalid("Mensagem vazia");
  const [m] = await db.insert(messages).values({ patientId, authorId: actor.id, text: text.trim(), fileId: fileId ?? null }).returning();
  return m;
}
export async function listMessages(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  return db.select().from(messages).where(eq(messages.patientId, patientId)).orderBy(messages.createdAt);
}
export { records };
