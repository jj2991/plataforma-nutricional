import { and, desc, eq, isNull, lte, ne, notInArray, sql } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";
import { clonePlan, computeDay, emptyPlan, checkSlot, type PlanDocument, type Totals, type TargetInput } from "@porcao/core";
import { db } from "../client";
import { dietPlans, planVersions, targets, dayTemplates, patients } from "../schema";
import { assertPatientAccess, audit, Conflict, Invalid, markConsultationDone, NotFound, requireNutritionist, type Actor } from "./context";
import { latestRestrictions } from "./patients";
import { professionalDataOf } from "./settings";

export async function createPlan(actor: Actor, patientId: string, name: string, from?: { planVersionId?: string; dayTemplateId?: string; planId?: string }) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  let draft: PlanDocument = emptyPlan();
  if (from?.planVersionId) {
    const v = await db.query.planVersions.findFirst({ where: eq(planVersions.id, from.planVersionId) });
    if (!v) throw new NotFound("Plano anterior não encontrado");
    await assertPatientAccess(actor, v.patientId, { clinical: true });
    draft = clonePlan(v.document);
  } else if (from?.planId) {
    // "Duplicar": copia o rascunho atual (sempre igual ou mais novo que a última versão publicada)
    const src = await getPlan(actor, from.planId);
    if (src.patientId !== patientId) throw new Invalid("Plano de outro paciente");
    draft = clonePlan(src.draft);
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

/** Planos excluídos ficam com status "arquivado": somem das listas, mas nada é apagado. */
export const archivedPlanIds = () => db.select({ id: dietPlans.id }).from(dietPlans).where(eq(dietPlans.status, "arquivado"));

export async function listPlans(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  return db.select().from(dietPlans).where(and(eq(dietPlans.patientId, patientId), ne(dietPlans.status, "arquivado"))).orderBy(desc(dietPlans.createdAt));
}

/**
 * Excluir plano = exclusão lógica (status "arquivado"). As versões publicadas continuam guardadas
 * (o diário e o histórico apontam para elas), mas o plano sai das listas e deixa de valer para o paciente.
 */
export async function deletePlan(actor: Actor, planId: string) {
  requireNutritionist(actor);
  const p = await getPlan(actor, planId);
  await db.update(dietPlans).set({ status: "arquivado" }).where(eq(dietPlans.id, planId));
  await audit(actor, "delete", "diet_plan", planId, p.patientId);
  return { ok: true };
}

export async function renamePlan(actor: Actor, planId: string, name: string) {
  requireNutritionist(actor);
  if (!name.trim()) throw new Invalid("Informe o nome do plano");
  await getPlan(actor, planId);
  const [row] = await db.update(dietPlans).set({ name: name.trim() }).where(eq(dietPlans.id, planId)).returning();
  return row;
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
  if (plan.status === "arquivado") throw new Invalid("Este plano foi excluído");
  const target = plan.targetId ? await db.query.targets.findFirst({ where: eq(targets.id, plan.targetId) }) : null;
  const latestT = await db.query.targets.findFirst({ where: and(eq(targets.patientId, plan.patientId), isNull(targets.deletedAt)), orderBy: desc(targets.createdAt) });
  const validFrom = opts.validFrom ?? new Date().toISOString().slice(0, 10);
  const res = await db.transaction(async (tx) => {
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
  // Plano salvo no dia de uma consulta marcada = consulta realizada (pedido do Jorge, 16/12)
  if (!res.duplicate) await markConsultationDone(plan.patientId, validFrom);
  return res;
}

/** Versão vigente numa data: a publicada mais recente com validFrom <= data. */
export async function versionForDate(patientId: string, date: string) {
  return db.query.planVersions.findFirst({
    where: and(eq(planVersions.patientId, patientId), lte(planVersions.validFrom, date), notInArray(planVersions.planId, archivedPlanIds())),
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
  return db.select().from(planVersions).where(and(eq(planVersions.patientId, patientId), notInArray(planVersions.planId, archivedPlanIds()))).orderBy(desc(planVersions.publishedAt));
}

/** Para o paciente: remove kcal/macros se o nutricionista não liberou. */
export function patientView<T extends { document: PlanDocument; totalsByDay: Record<string, Totals> }>(v: T) {
  if (v.document.showNutrientsToPatient) return v;
  return { ...v, totalsByDay: {} };
}

/**
 * Conteúdo do PDF de um plano: a última versão publicada; sem versão, o rascunho.
 * Sem checagem de acesso: chame só depois de validar o usuário ou o link assinado.
 */
export async function pdfSource(ref: { versionId?: string; planId?: string; draft?: boolean }) {
  const v = ref.draft ? undefined : ref.versionId
    ? await db.query.planVersions.findFirst({ where: eq(planVersions.id, ref.versionId) })
    : await db.query.planVersions.findFirst({ where: eq(planVersions.planId, ref.planId!), orderBy: desc(planVersions.versionNumber) });
  const plan = await db.query.dietPlans.findFirst({ where: eq(dietPlans.id, v?.planId ?? ref.planId!) });
  if (!plan || plan.status === "arquivado") throw new NotFound("Plano não encontrado");
  const pat = await db.query.patients.findFirst({ where: eq(patients.id, plan.patientId) });
  const professional = pat ? await professionalDataOf(pat.nutritionistId) : null;
  const base = { planId: plan.id, patientId: plan.patientId, patientName: pat?.fullName ?? "", planName: plan.name, professional };
  if (v) return { ...base, versionId: v.id, versionNumber: v.versionNumber, validFrom: v.validFrom, document: v.document, totalsByDay: v.totalsByDay, draft: false };
  return { ...base, versionId: null, versionNumber: 0, validFrom: new Date().toISOString().slice(0, 10), document: plan.draft, totalsByDay: totalsByDay(plan.draft), draft: true };
}

/**
 * Link do PDF para mandar ao paciente (WhatsApp/e-mail): assinado (HMAC) e com validade de 30 dias.
 * Aponta para a versão publicada que existia no envio; sem versão, para o rascunho do plano.
 */
const SHARE_TTL_DAYS = 30;
const shareSig = (ref: string, exp: number) => createHmac("sha256", process.env.FILE_URL_SECRET ?? "dev").update(`plan-pdf.${ref}.${exp}`).digest("base64url");

export async function sharePdf(actor: Actor, planId: string) {
  requireNutritionist(actor);
  const plan = await getPlan(actor, planId);
  if (plan.status === "arquivado") throw new NotFound("Plano não encontrado");
  const v = await db.query.planVersions.findFirst({ where: eq(planVersions.planId, planId), orderBy: desc(planVersions.versionNumber) });
  const ref = v ? `v:${v.id}` : `p:${planId}`;
  const exp = Math.floor(Date.now() / 1000) + SHARE_TTL_DAYS * 86400;
  await audit(actor, "share_pdf", "diet_plan", planId, plan.patientId, { ref });
  return { token: `${Buffer.from(`${ref}.${exp}`).toString("base64url")}.${shareSig(ref, exp)}`, expiresAt: new Date(exp * 1000).toISOString(), versionNumber: v?.versionNumber ?? null };
}

/** Confere o link assinado e devolve a referência (versão ou plano), ou null se inválido/vencido. */
export function verifyShareToken(token: string): { versionId?: string; planId?: string } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const raw = Buffer.from(body, "base64url").toString();
  const dot = raw.lastIndexOf(".");
  const ref = raw.slice(0, dot), exp = Number(raw.slice(dot + 1));
  if (!ref || !Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  const ok = shareSig(ref, exp);
  if (ok.length !== sig.length || !timingSafeEqual(Buffer.from(ok), Buffer.from(sig))) return null;
  return ref.startsWith("v:") ? { versionId: ref.slice(2) } : ref.startsWith("p:") ? { planId: ref.slice(2) } : null;
}
