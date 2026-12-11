/**
 * Consultas: cada consulta é um cartão na linha do tempo. Tudo o que foi registrado no mesmo dia
 * (anamnese, avaliação física, meta, dieta publicada, anotações e o horário da agenda) entra nela.
 * Apagar é exclusão lógica: some da tela, fica no banco e na auditoria. Dietas publicadas não são
 * apagadas (o paciente já recebeu); continuam no histórico do plano alimentar.
 */
import { and, asc, eq, isNull, ne, notInArray } from "drizzle-orm";
import { ageOn, compositionSummary, findActivityLevel, findFormula, manualEnergyLabel, findSkinfoldProtocol, referenceOption, resolveTargets, sortSlots, type Totals } from "@porcao/core";
import { db } from "../client";
import { anamneses, appointments, assessments, consultations as consultationsT, patients, planVersions, records, targets } from "../schema";
import { assertPatientAccess, audit, Invalid, NotFound, renewAppAccess, requireNutritionist, type Actor } from "./context";
import { archivedPlanIds } from "./plans";

/** Dia (AAAA-MM-DD) no fuso do consultório. */
const TZ = "America/Sao_Paulo";
export const dayOf = (d: Date | string) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d)));

/** Registros automáticos (a própria seção já mostra os dados). */
const AUTO_KINDS = new Set(["avaliacao", "meta", "anamnese"]);
const MAIN_NOTE_KINDS = ["consulta", "retorno", "evolucao"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function patientData(patientId: string) {
  const [appts, recs, evals, tgts, versions, anams] = await Promise.all([
    db.select().from(appointments).where(and(eq(appointments.patientId, patientId), ne(appointments.status, "cancelada"))).orderBy(asc(appointments.startsAt)),
    db.select().from(records).where(and(eq(records.patientId, patientId), isNull(records.deletedAt))).orderBy(asc(records.occurredAt)),
    db.select().from(assessments).where(and(eq(assessments.patientId, patientId), isNull(assessments.deletedAt))).orderBy(asc(assessments.date), asc(assessments.createdAt)),
    db.select().from(targets).where(and(eq(targets.patientId, patientId), isNull(targets.deletedAt))).orderBy(asc(targets.createdAt)),
    db.select().from(planVersions).where(and(eq(planVersions.patientId, patientId), notInArray(planVersions.planId, archivedPlanIds()))).orderBy(asc(planVersions.validFrom), asc(planVersions.publishedAt)),
    db.select().from(anamneses).where(and(eq(anamneses.patientId, patientId), isNull(anamneses.deletedAt))).orderBy(asc(anamneses.createdAt)),
  ]);
  return { appts, recs, evals, tgts, versions, anams };
}

const fatOf = (a?: typeof assessments.$inferSelect) => {
  const r = a?.result as { skinfold?: { status: string; bodyFatPct?: number }; jp7?: { status: string; bodyFatPct?: number }; imported?: { bodyFatPct?: number } } | null;
  // %G calculado aqui; se não der (cadastro incompleto), o %G que veio do Dietbox
  const v = r?.skinfold?.status === "completa" ? r.skinfold.bodyFatPct : r?.jp7?.status === "completa" ? r.jp7.bodyFatPct : a?.bioimpedance?.bodyFatPct ?? r?.imported?.bodyFatPct;
  return v ?? null;
};
const last = <T,>(xs: T[]) => xs[xs.length - 1];

export async function consultations(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  const [rows, d, [pt]] = await Promise.all([
    db.select().from(consultationsT).where(and(eq(consultationsT.patientId, patientId), isNull(consultationsT.deletedAt))).orderBy(asc(consultationsT.date), asc(consultationsT.createdAt)),
    patientData(patientId),
    db.select({ sex: patients.sex, birthDate: patients.birthDate }).from(patients).where(eq(patients.id, patientId)).limit(1),
  ]);
  // O resumo se monta sozinho: cada data com anamnese, avaliação, gasto energético, plano, anotação
  // principal ou texto do dia vira um cartão. A linha em "consultations" só guarda título/texto do dia.
  const days = new Set<string>(rows.map((c) => c.date));
  for (const a of d.anams) days.add(dayOf(a.createdAt));
  for (const a of d.evals) days.add(a.date);
  for (const t of d.tgts) days.add(dayOf(t.createdAt));
  for (const v of d.versions) days.add(v.validFrom);
  for (const r of d.recs) if (MAIN_NOTE_KINDS.includes(r.kind)) days.add(dayOf(r.occurredAt));
  const out = [...days].sort().map((date, idx) => {
    const row = last(rows.filter((x) => x.date === date));
    const c = row ?? { id: `dia:${date}`, date, title: "", summary: "", private: true, updatedAt: null };
    const appointment = last(d.appts.filter((a) => dayOf(a.startsAt) === c.date));
    const notes = d.recs.filter((r) => !AUTO_KINDS.has(r.kind) && dayOf(r.occurredAt) === c.date);
    const anam = last(d.anams.filter((a) => dayOf(a.createdAt) === c.date));
    const a = last(d.evals.filter((x) => x.date === c.date));
    const tgt = last(d.tgts.filter((t) => dayOf(t.createdAt) === c.date));
    const v = last(d.versions.filter((x) => x.validFrom === c.date)) ?? last(d.versions.filter((x) => dayOf(x.publishedAt) === c.date));

    let assessment = null;
    if (a) {
      const prev = last(d.evals.filter((x) => x.date < a.date));
      const f = fatOf(a), pf = fatOf(prev);
      const lean = a.weightKg && f !== null ? a.weightKg * (1 - f / 100) : null;
      const prevLean = prev?.weightKg && pf !== null ? prev.weightKg * (1 - pf / 100) : null;
      const dd = (x: number | null | undefined, y: number | null | undefined) => (x != null && y != null ? x - y : null);
      assessment = {
        id: a.id, status: a.status, method: findSkinfoldProtocol(a.method ?? "")?.label ?? a.method,
        weightKg: a.weightKg, heightCm: a.heightCm, bmi: (a.result as { bmi?: number } | null)?.bmi ?? null, fatPct: f, leanKg: lean,
        waistCm: a.circumferences.waist?.value ?? null, hipCm: a.circumferences.hip?.value ?? null,
        composition: pt ? compositionSummary({ sex: pt.sex, ageYears: pt.birthDate ? ageOn(pt.birthDate, new Date(a.date + "T12:00")) : null, knownFatPct: (a.result as { imported?: { bodyFatPct?: number } } | null)?.imported?.bodyFatPct ?? null, weightKg: a.weightKg, heightCm: a.heightCm, method: a.method, skinfolds: a.skinfolds, abdomenCm: a.circumferences.abdomen?.value ?? null, bioFatPct: a.bioimpedance?.bodyFatPct ?? null }) : null,
        delta: prev ? { weightKg: dd(a.weightKg, prev.weightKg), fatPct: dd(f, pf), leanKg: dd(lean, prevLean), waistCm: dd(a.circumferences.waist?.value, prev.circumferences.waist?.value) } : null,
      };
    }
    let target = null;
    if (tgt) {
      const e = tgt.energy;
      const resolved = resolveTargets(tgt.input);
      target = {
        id: tgt.id, method: e.method, formula: e.method === "manual" ? manualEnergyLabel(e) : e.formulaId ? findFormula(e.formulaId)?.name ?? e.formulaId : null,
        bmrKcal: e.bmrKcal ?? null, teeKcal: e.teeKcal ?? null, activityFactor: e.activityFactor ?? null,
        activityLevel: e.activityLevel ? findActivityLevel(e.activityLevel)?.label ?? e.activityLevel : null, adjustmentKcal: e.adjustmentKcal ?? null, targetKcal: e.targetKcal,
        macros: Object.values(resolved.macros).map((m) => ({ key: m.key, gPerDay: m.gPerDay, gPerKg: m.gPerKg, pct: m.pctOfTargetEnergy })),
      };
    }
    const diet = v ? {
      id: v.id, planId: v.planId, versionNumber: v.versionNumber, validFrom: v.validFrom,
      days: v.document.days.map((day) => {
        const t = (v.totalsByDay as Record<string, Totals>)[day.id];
        return {
          name: day.name, kcal: t?.energy_kcal?.value ?? null, protein: t?.protein_g?.value ?? null, carb: t?.carbohydrate_g?.value ?? null, fat: t?.lipids_g?.value ?? null,
          meals: sortSlots(day.slots).map((s) => ({ time: s.time, label: s.label, main: referenceOption(s)?.name ?? "—", alternatives: s.options.length - 1 })),
        };
      }),
    } : null;
    return {
      id: c.id, saved: !!row, date: c.date, title: c.title || (idx === 0 ? "Consulta inicial" : `Retorno ${idx}`), summary: c.summary, private: c.private, updatedAt: c.updatedAt,
      appointment: appointment ? { kind: appointment.kind, status: appointment.status, modality: appointment.modality, startsAt: appointment.startsAt } : null,
      notes: notes.map((n) => ({ id: n.id, kind: n.kind, title: n.title, content: n.content, private: n.private, occurredAt: n.occurredAt })),
      anamnesis: anam ? { id: anam.id, changeNote: anam.changeNote, data: anam.data } : null,
      assessment, target, diet,
    };
  });
  return out.reverse(); // mais recente primeiro
}

export interface ConsultationInput { date: string; title?: string; summary?: string; private?: boolean }

function clean(v: ConsultationInput) {
  if (!DATE_RE.test(v.date ?? "")) throw new Invalid("Informe a data da consulta");
  return { date: v.date, title: (v.title ?? "").trim(), summary: (v.summary ?? "").trim(), private: v.private ?? true };
}

export async function createConsultation(actor: Actor, patientId: string, input: ConsultationInput) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  const v = clean(input);
  // Um cartão por data: se o dia já tem texto salvo, atualiza em vez de duplicar.
  const same = await db.query.consultations.findFirst({ where: and(eq(consultationsT.patientId, patientId), eq(consultationsT.date, v.date), isNull(consultationsT.deletedAt)) });
  if (same) return updateConsultation(actor, same.id, { ...v, title: v.title || same.title });
  if (!v.title) {
    const n = (await db.select({ id: consultationsT.id }).from(consultationsT).where(and(eq(consultationsT.patientId, patientId), isNull(consultationsT.deletedAt)))).length;
    v.title = n === 0 ? "Consulta inicial" : `Retorno ${n}`;
  }
  const [row] = await db.insert(consultationsT).values({ patientId, ...v, createdBy: actor.id }).returning();
  await renewAppAccess(patientId, v.date);
  await audit(actor, "create", "consultation", row.id, patientId);
  return row;
}

async function own(actor: Actor, id: string) {
  requireNutritionist(actor);
  const c = await db.query.consultations.findFirst({ where: and(eq(consultationsT.id, id), isNull(consultationsT.deletedAt)) });
  if (!c) throw new NotFound("Consulta não encontrada");
  await assertPatientAccess(actor, c.patientId, { clinical: true });
  return c;
}

export async function updateConsultation(actor: Actor, id: string, input: ConsultationInput) {
  const c = await own(actor, id);
  const v = clean(input);
  if (!v.title) throw new Invalid("Informe o título da consulta");
  const [row] = await db.update(consultationsT).set({ ...v, updatedAt: new Date() }).where(eq(consultationsT.id, id)).returning();
  await audit(actor, "update", "consultation", id, c.patientId, { before: { date: c.date, title: c.title, summary: c.summary, private: c.private } });
  return row;
}

/** Apaga o dia do resumo e o que foi registrado nele (anamnese, avaliação, gasto energético, anotações). Dieta publicada fica. */
export async function deleteDay(actor: Actor, patientId: string, date: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  if (!DATE_RE.test(date)) throw new Invalid("Data inválida");
  const now = new Date();
  const d = await patientData(patientId);
  const sameDay = (x: Date) => dayOf(x) === date;
  const rows = await db.select({ id: consultationsT.id }).from(consultationsT).where(and(eq(consultationsT.patientId, patientId), eq(consultationsT.date, date), isNull(consultationsT.deletedAt)));
  const ids = {
    consultations: rows.map((r) => r.id),
    anamneses: d.anams.filter((a) => sameDay(a.createdAt)).map((a) => a.id),
    assessments: d.evals.filter((a) => a.date === date).map((a) => a.id),
    targets: d.tgts.filter((t) => sameDay(t.createdAt)).map((t) => t.id),
    records: d.recs.filter((r) => sameDay(r.occurredAt)).map((r) => r.id),
  };
  await db.transaction(async (tx) => {
    for (const x of ids.consultations) await tx.update(consultationsT).set({ deletedAt: now }).where(eq(consultationsT.id, x));
    for (const x of ids.anamneses) await tx.update(anamneses).set({ deletedAt: now }).where(eq(anamneses.id, x));
    for (const x of ids.assessments) await tx.update(assessments).set({ deletedAt: now }).where(eq(assessments.id, x));
    for (const x of ids.targets) await tx.update(targets).set({ deletedAt: now }).where(eq(targets.id, x));
    for (const x of ids.records) await tx.update(records).set({ deletedAt: now }).where(eq(records.id, x));
  });
  await audit(actor, "delete", "consultation", ids.consultations[0] ?? date, patientId, ids);
  return { ok: true, removed: ids };
}

/** Apaga pelo id da linha (rota antiga): apaga o dia inteiro. */
export async function deleteConsultation(actor: Actor, id: string) {
  const c = await own(actor, id);
  return deleteDay(actor, c.patientId, c.date);
}

/**
 * Bancos de antes das consultas como entidade: cria uma consulta por dia que tinha atendimento,
 * avaliação, meta ou dieta. A anotação principal do dia vira o resumo da consulta. Idempotente:
 * só mexe em pacientes que nunca tiveram consulta cadastrada.
 */
const BACKFILL_BEFORE = new Date("2026-12-09T00:00:00-03:00"); // pacientes cadastrados antes das consultas existirem
export async function backfillConsultations(onlyPatientId?: string) {
  const all = (await db.select({ id: patients.id, nutritionistId: patients.nutritionistId, createdAt: patients.createdAt }).from(patients).where(isNull(patients.deletedAt)))
    .filter((p) => (onlyPatientId ? p.id === onlyPatientId : p.createdAt < BACKFILL_BEFORE));
  let created = 0;
  for (const p of all) {
    const any = await db.query.consultations.findFirst({ where: eq(consultationsT.patientId, p.id) });
    if (any) continue;
    const d = await patientData(p.id);
    const today = dayOf(new Date());
    const days = new Set<string>();
    for (const a of d.appts) { const x = dayOf(a.startsAt); if (x <= today) days.add(x); }
    for (const a of d.evals) days.add(a.date);
    for (const t of d.tgts) days.add(dayOf(t.createdAt));
    for (const v of d.versions) days.add(v.validFrom);
    for (const r of d.recs) if (MAIN_NOTE_KINDS.includes(r.kind)) days.add(dayOf(r.occurredAt));
    let n = 0;
    for (const day of [...days].sort()) {
      const appt = last(d.appts.filter((a) => dayOf(a.startsAt) === day));
      const note = d.recs.find((r) => MAIN_NOTE_KINDS.includes(r.kind) && dayOf(r.occurredAt) === day);
      const title = appt?.notes || note?.title || (n === 0 ? "Consulta inicial" : `Retorno ${n}`);
      await db.insert(consultationsT).values({ patientId: p.id, date: day, title, summary: note?.content ?? "", private: note?.private ?? true, createdBy: p.nutritionistId, createdAt: new Date(`${day}T12:00:00-03:00`) });
      if (note) await db.update(records).set({ deletedAt: new Date() }).where(eq(records.id, note.id)); // virou o resumo
      n++; created++;
    }
  }
  return created;
}
