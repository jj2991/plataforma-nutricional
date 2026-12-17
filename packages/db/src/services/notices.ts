/** Recado do nutri: popup que o paciente vê uma única vez, se abrir o app nas 24 h seguintes ao envio. */
import { and, desc, eq, gt, inArray, isNull, notExists, or, exists, sql } from "drizzle-orm";
import { cleanNoticeText, NOTICE_HOURS, NOTICE_MAX_CHARS } from "@porcao/core";
import { db } from "../client";
import { nutriNotices, nutriNoticeTargets, nutriNoticeViews, patients } from "../schema";
import { Forbidden, Invalid, NotFound, audit, type Actor } from "./context";

export interface NoticeInput { text?: unknown; all?: unknown; patientIds?: unknown }

function onlyNutri(actor: Actor) {
  if (actor.role !== "nutritionist") throw new Forbidden("Só o nutricionista envia recados");
}

export async function createNotice(actor: Actor, input: NoticeInput) {
  onlyNutri(actor);
  const text = cleanNoticeText(typeof input.text === "string" ? input.text : "").trim();
  if (!text) throw new Invalid("Escreva o recado");
  if (text.length > NOTICE_MAX_CHARS) throw new Invalid(`O recado pode ter até ${NOTICE_MAX_CHARS} caracteres`);
  const all = input.all === true;
  const ids = all ? [] : [...new Set(Array.isArray(input.patientIds) ? input.patientIds.filter((x): x is string => typeof x === "string") : [])];
  if (!all && !ids.length) throw new Invalid("Escolha ao menos um paciente ou marque “Todos”");
  const own = [eq(patients.nutritionistId, actor.id), isNull(patients.deletedAt), eq(patients.archived, false)];
  let count: number;
  if (all) {
    count = (await db.select({ n: sql<number>`count(*)::int` }).from(patients).where(and(...own)))[0]?.n ?? 0;
  } else {
    const found = await db.select({ id: patients.id }).from(patients).where(and(...own, inArray(patients.id, ids)));
    if (found.length !== ids.length) throw new NotFound("Algum paciente escolhido não foi encontrado");
    count = found.length;
  }
  const expiresAt = new Date(Date.now() + NOTICE_HOURS * 3600_000);
  const notice = await db.transaction(async (tx) => {
    const [n] = await tx.insert(nutriNotices).values({ nutritionistId: actor.id, text, allPatients: all, recipientCount: count, expiresAt }).returning();
    if (!all) await tx.insert(nutriNoticeTargets).values(ids.map((patientId) => ({ noticeId: n!.id, patientId })));
    return n!;
  });
  await audit(actor, "create", "nutri_notice", notice.id, null, { all, recipients: count });
  return { id: notice.id };
}

/** Recados das últimas 24 h (ainda no ar) e dos 7 dias anteriores, com quantos já viram. */
export async function listNotices(actor: Actor) {
  onlyNutri(actor);
  const since = new Date(Date.now() - 7 * 86400_000);
  const rows = await db.select({
    id: nutriNotices.id, text: nutriNotices.text, allPatients: nutriNotices.allPatients, recipientCount: nutriNotices.recipientCount,
    createdAt: nutriNotices.createdAt, expiresAt: nutriNotices.expiresAt,
    seen: sql<number>`(select count(*)::int from nutri_notice_views v where v.notice_id = "nutri_notices"."id")`,
    names: sql<string[]>`coalesce((select array_agg(p.full_name order by p.full_name) from nutri_notice_targets t join patients p on p.id = t.patient_id where t.notice_id = "nutri_notices"."id"), '{}')`,
  }).from(nutriNotices)
    .where(and(eq(nutriNotices.nutritionistId, actor.id), isNull(nutriNotices.deletedAt), gt(nutriNotices.expiresAt, since)))
    .orderBy(desc(nutriNotices.createdAt));
  const now = Date.now();
  return rows.map((r) => ({ ...r, active: r.expiresAt.getTime() > now }));
}

/** Tirar do ar: quem ainda não viu não vê mais. */
export async function deleteNotice(actor: Actor, id: string) {
  onlyNutri(actor);
  const r = await db.update(nutriNotices).set({ deletedAt: new Date() })
    .where(and(eq(nutriNotices.id, id), eq(nutriNotices.nutritionistId, actor.id), isNull(nutriNotices.deletedAt))).returning({ id: nutriNotices.id });
  if (!r.length) throw new NotFound("Recado não encontrado");
  await audit(actor, "delete", "nutri_notice", id, null, {});
}

/**
 * App do paciente: recados no ar que ele ainda não viu. Entregar = marcar como visto,
 * então o mesmo recado nunca aparece duas vezes (o app só visualiza, não grava nada).
 */
export async function takePendingNotices(actor: Actor) {
  if (actor.role !== "patient" || !actor.patientId) return [];
  const pid = actor.patientId;
  const rows = await db.select({ id: nutriNotices.id, text: nutriNotices.text, createdAt: nutriNotices.createdAt }).from(nutriNotices).where(and(
    eq(nutriNotices.nutritionistId, actor.nutritionistId), isNull(nutriNotices.deletedAt), gt(nutriNotices.expiresAt, new Date()),
    or(eq(nutriNotices.allPatients, true), exists(db.select({ x: sql`1` }).from(nutriNoticeTargets).where(and(eq(nutriNoticeTargets.noticeId, nutriNotices.id), eq(nutriNoticeTargets.patientId, pid))))),
    notExists(db.select({ x: sql`1` }).from(nutriNoticeViews).where(and(eq(nutriNoticeViews.noticeId, nutriNotices.id), eq(nutriNoticeViews.patientId, pid)))),
  )).orderBy(nutriNotices.createdAt);
  if (!rows.length) return [];
  // Só entrega os que esta chamada conseguiu marcar (duas abas abertas juntas não mostram em dobro).
  const marked = await db.insert(nutriNoticeViews).values(rows.map((r) => ({ noticeId: r.id, patientId: pid }))).onConflictDoNothing().returning({ id: nutriNoticeViews.noticeId });
  const ok = new Set(marked.map((m) => m.id));
  return rows.filter((r) => ok.has(r.id));
}
