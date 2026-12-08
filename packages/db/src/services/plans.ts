import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { clonePlan, computeDay, emptyPlan, checkSlot, type PlanDocument, type Totals, type TargetInput } from "@porcao/core";
import { db } from "../client";
import { dietPlans, planVersions, targets, dayTemplates } from "../schema";
import { assertPatientAccess, audit, Conflict, Invalid, NotFound, requireNutritionist, type Actor } from "./context";
import { latestRestrictions } from "./patients";

export async function createPlan(actor: Actor, patientId: string, name: string, from?: { planVersionId?: string; dayTemplateId?: string }) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  let draft: PlanDocument = emptyPlan();
  if (from?.planVersionId) {
    const v = await db.query.planVersions.findFirst({ where: eq(planVersions.id, from.planVersionId) });
    if (!v) throw new NotFound("Plano anterior não encontrado");
    await assertPatientAccess(actor, v.patientId, { clinical: true });
    draft = clonePlan(v.document);
  } else if (from?.dayTemplateId) {
    const t = await db.query.dayTemplates.findFirst({ where: and(eq(dayTemplates.id, from.dayTemplateId), eq(dayTemplates.ownerId, actor.id)) });
    if (!t) throw new NotFound("Modelo não encontrado");
    draft = clonePlan(t.document);
  }
  const target = await db.query.targets.findFirst({ where: and(eq(targets.patientId, patientId), isNull(targets.deletedAt)), orderBy: desc(targets.createdAt) });
  const [p] = await db.insert(dietPlans).values({ patientId, name, draft, targetId: target?.id ?? null }).returning();
  await audit(actor, "create", "diet_plan", p.id, patientId);
  return p;
}

export async function getPlan(actor: Actor, planId: string) {
  const p = await db.query.dietPlans.findFirst({ where: eq(dietPlans.id, planId) });
  if (!p) throw new NotFound("Plano não encontrado");
  await assertPatientAccess(actor, p.patientId, { clinical: true });
  return p;
}

export async function listPlans(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(dietPlans).where(eq(dietPlans.patientId, patientId)).orderBy(desc(dietPlans.createdAt));
}

/**
 * Salvamento automático do rascunho com controle de concorrência:
 * o cliente envia a revisão que conhece; se outra aba salvou antes, recebe 409 com o rascunho atual.
 */
export async function saveDraft(actor: Actor, planId: string, draft: PlanDocument, baseRevision: number) {
  requireNutritionist(actor);
  await getPlan(actor, planId);
  const [row] = await db
    .update(dietPlans)
    .set({ draft, draftRevision: sql`${dietPlans.draftRevision} + 1`, draftSavedAt: new Date() })
    .where(and(eq(dietPlans.id, planId), eq(dietPlans.draftRevision, baseRevision)))
    .returning();
  if (!row) {
    const cur = await db.query.dietPlans.findFirst({ where: eq(dietPlans.id, planId) });
    throw new Conflict("O rascunho foi alterado em outra janela", { revision: cur?.draftRevision, draft: cur?.draft });
  }
  return { revision: row.draftRevision, savedAt: row.draftSavedAt };
}

export function totalsByDay(doc: PlanDocument): Record<string, Totals> {
  return Object.fromEntries(doc.days.map((d) => [d.id, computeDay(d)]));
}

/** Pendências antes de publicar: horários vazios, itens sem quantidade válida, restrições. */
export async function prePublishCheck(planId: string, doc: PlanDocument) {
  const p = await db.query.dietPlans.findFirst({ where: eq(dietPlans.id, planId) });
  const r = await latestRestrictions(p!.patientId);
  const issues: string[] = [];
  if (!doc.days.length) issues.push("O plano não tem nenhum cardápio.");
  for (const d of doc.days) for (const s of d.slots) {
    if (!s.options.length) issues.push(`${d.name}: ${s.label} está vazio.`);
    for (const f of checkSlot(s, r).flags) issues.push(`${d.name}: ${f.reason}`);
  }
  return issues;
}

/**
 * Publicar: cria versão imutável com o documento e os totais aprovados.
 * idempotencyKey evita publicação duplicada (duplo clique, reenvio da rede).
 */
export async function publish(actor: Actor, planId: string, opts: { idempotencyKey: string; expectedRevision: number; validFrom?: string }) {
  requireNutritionist(actor);
  if (!opts.idempotencyKey) throw new Invalid("idempotencyKey obrigatório");
  const plan = await getPlan(actor, planId);
  const existing = await db.query.planVersions.findFirst({ where: and(eq(planVersions.planId, planId), eq(planVersions.idempotencyKey, opts.idempotencyKey)) });
  if (existing) return { version: existing, duplicate: true };
  if (plan.draftRevision !== opts.expectedRevision) throw new Conflict("Há alterações mais recentes no rascunho; revise antes de publicar", { revision: plan.draftRevision });
  if (!plan.draft.days.length) throw new Invalid("O plano não tem nenhum cardápio");
  const target = plan.targetId ? await db.query.targets.findFirst({ where: eq(targets.id, plan.targetId) }) : null;
  const latestT = await db.query.targets.findFirst({ where: and(eq(targets.patientId, plan.patientId), isNull(targets.deletedAt)), orderBy: desc(targets.createdAt) });
  const validFrom = opts.validFrom ?? new Date().toISOString().slice(0, 10);
  return db.transaction(async (tx) => {
    const last = await tx.query.planVersions.findFirst({ where: eq(planVersions.planId, planId), orderBy: desc(planVersions.versionNumber) });
    try {
      const [v] = await tx.insert(planVersions).values({
        planId, patientId: plan.patientId, versionNumber: (last?.versionNumber ?? 0) + 1,
        document: plan.draft, totalsByDay: totalsByDay(plan.draft),
        targetSnapshot: ((latestT ?? target)?.input ?? null) as TargetInput | null,
        validFrom, idempotencyKey: opts.idempotencyKey, sourceDraftRevision: plan.draftRevision, publishedBy: actor.id,
      }).returning();
      await tx.update(dietPlans).set({ status: "publicado" }).where(eq(dietPlans.id, planId));
      await audit(actor, "publish", "plan_version", v.id, plan.patientId, { version: v.versionNumber });
      return { version: v, duplicate: false };
    } catch (e) {
      if (String((e as { code?: string }).code) === "23505") {
        const again = await db.query.planVersions.findFirst({ where: and(eq(planVersions.planId, planId), eq(planVersions.idempotencyKey, opts.idempotencyKey)) });
        if (again) return { version: again, duplicate: true };
      }
      throw e;
    }
  });
}

/** Versão vigente numa data: a publicada mais recente com validFrom <= data. */
export async function versionForDate(patientId: string, date: string) {
  return db.query.planVersions.findFirst({
    where: and(eq(planVersions.patientId, patientId), lte(planVersions.validFrom, date)),
    orderBy: [desc(planVersions.validFrom), desc(planVersions.publishedAt)],
  });
}

export async function currentPublished(actor: Actor, patientId: string, date = new Date().toISOString().slice(0, 10)) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  return (await versionForDate(patientId, date)) ?? null;
}

export async function getVersion(actor: Actor, versionId: string) {
  const v = await db.query.planVersions.findFirst({ where: eq(planVersions.id, versionId) });
  if (!v) throw new NotFound();
  await assertPatientAccess(actor, v.patientId, { patientMay: true });
  return v;
}

export async function listVersions(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { patientMay: true });
  return db.select().from(planVersions).where(eq(planVersions.patientId, patientId)).orderBy(desc(planVersions.publishedAt));
}

/** Para o paciente: remove kcal/macros se o nutricionista não liberou. */
export function patientView<T extends { document: PlanDocument; totalsByDay: Record<string, Totals> }>(v: T) {
  if (v.document.showNutrientsToPatient) return v;
  return { ...v, totalsByDay: {} };
}
