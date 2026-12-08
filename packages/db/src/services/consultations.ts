/**
 * Prontuário organizado por consulta: junta, por dia, o atendimento da agenda, as anotações,
 * a avaliação física, a meta e a versão da dieta publicadas naquele dia.
 */
import { and, asc, eq, ne } from "drizzle-orm";
import { findFormula, findSkinfoldProtocol, referenceOption, resolveTargets, sortSlots, type Totals } from "@porcao/core";
import { db } from "../client";
import { appointments, assessments, planVersions, records, targets } from "../schema";
import { assertPatientAccess, type Actor } from "./context";

/** Dia (AAAA-MM-DD) no fuso do consultório. */
const TZ = "America/Sao_Paulo";
export const dayOf = (d: Date | string) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d)));

/** Registros criados automaticamente (a própria seção já mostra os dados). */
const AUTO_KINDS = new Set(["avaliacao", "meta"]);

export async function consultations(actor: Actor, patientId: string) {
  await assertPatientAccess(actor, patientId, { clinical: true });
  const [appts, recs, evals, tgts, versions] = await Promise.all([
    db.select().from(appointments).where(and(eq(appointments.patientId, patientId), ne(appointments.status, "cancelada"))).orderBy(asc(appointments.startsAt)),
    db.select().from(records).where(eq(records.patientId, patientId)).orderBy(asc(records.occurredAt)),
    db.select().from(assessments).where(eq(assessments.patientId, patientId)).orderBy(asc(assessments.date), asc(assessments.createdAt)),
    db.select().from(targets).where(eq(targets.patientId, patientId)).orderBy(asc(targets.createdAt)),
    db.select().from(planVersions).where(eq(planVersions.patientId, patientId)).orderBy(asc(planVersions.validFrom), asc(planVersions.publishedAt)),
  ]);

  type Group = { date: string; appointment?: (typeof appts)[number]; notes: (typeof recs)[number][]; assessment?: (typeof evals)[number]; target?: (typeof tgts)[number]; version?: (typeof versions)[number] };
  const groups = new Map<string, Group>();
  const g = (date: string) => { if (!groups.has(date)) groups.set(date, { date, notes: [] }); return groups.get(date)!; };
  const now = dayOf(new Date());
  for (const a of appts) { const d = dayOf(a.startsAt); if (d <= now) g(d).appointment = a; }
  for (const r of recs) if (!AUTO_KINDS.has(r.kind)) g(dayOf(r.occurredAt)).notes.push(r);
  for (const a of evals) g(a.date).assessment = a; // a última do dia vale
  for (const t of tgts) g(dayOf(t.createdAt)).target = t;
  for (const v of versions) g(v.validFrom).version = v;

  const fat = (a?: (typeof evals)[number]) => {
    const r = a?.result as { skinfold?: { status: string; bodyFatPct?: number }; jp7?: { status: string; bodyFatPct?: number } } | null;
    const v = r?.skinfold?.status === "completa" ? r.skinfold.bodyFatPct : r?.jp7?.status === "completa" ? r.jp7.bodyFatPct : a?.bioimpedance?.bodyFatPct;
    return v ?? null;
  };
  const sorted = [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
  let prevEval: (typeof evals)[number] | undefined;
  let consultNo = 0;
  const out = sorted.map((grp) => {
    const isConsult = !!(grp.appointment || grp.assessment || grp.target || grp.version);
    if (isConsult) consultNo++;
    const mainNote = grp.notes.find((n) => ["consulta", "retorno", "evolucao"].includes(n.kind));
    const title = grp.appointment?.notes || mainNote?.title || (isConsult ? (consultNo === 1 ? "Consulta inicial" : `Retorno ${consultNo - 1}`) : grp.notes[0]?.title ?? "Registro");

    let assessment = null;
    if (grp.assessment) {
      const a = grp.assessment;
      const f = fat(a);
      const lean = a.weightKg && f !== null ? a.weightKg * (1 - f / 100) : null;
      const pf = fat(prevEval);
      const prevLean = prevEval?.weightKg && pf !== null ? prevEval.weightKg * (1 - pf / 100) : null;
      const d = (x: number | null | undefined, y: number | null | undefined) => (x != null && y != null ? x - y : null);
      assessment = {
        id: a.id, status: a.status, method: findSkinfoldProtocol(a.method ?? "")?.label ?? a.method,
        weightKg: a.weightKg, heightCm: a.heightCm, bmi: (a.result as { bmi?: number } | null)?.bmi ?? null, fatPct: f, leanKg: lean,
        waistCm: a.circumferences.waist?.value ?? null, hipCm: a.circumferences.hip?.value ?? null,
        delta: prevEval ? { weightKg: d(a.weightKg, prevEval.weightKg), fatPct: d(f, pf), leanKg: d(lean, prevLean), waistCm: d(a.circumferences.waist?.value, prevEval.circumferences.waist?.value) } : null,
      };
      prevEval = a;
    }

    let target = null;
    if (grp.target) {
      const e = grp.target.energy;
      const resolved = resolveTargets(grp.target.input);
      target = {
        method: e.method, formula: e.formulaId ? findFormula(e.formulaId)?.name ?? e.formulaId : null,
        bmrKcal: e.bmrKcal ?? null, teeKcal: e.teeKcal ?? null, activityFactor: e.activityFactor ?? null, adjustmentKcal: e.adjustmentKcal ?? null, targetKcal: e.targetKcal,
        macros: Object.values(resolved.macros).map((m) => ({ key: m.key, gPerDay: m.gPerDay, gPerKg: m.gPerKg, pct: m.pctOfTargetEnergy })),
      };
    }

    let diet = null;
    if (grp.version) {
      const v = grp.version;
      diet = {
        id: v.id, planId: v.planId, versionNumber: v.versionNumber, validFrom: v.validFrom,
        days: v.document.days.map((day) => {
          const t = (v.totalsByDay as Record<string, Totals>)[day.id];
          return {
            name: day.name, kcal: t?.energy_kcal?.value ?? null, protein: t?.protein_g?.value ?? null, carb: t?.carbohydrate_g?.value ?? null, fat: t?.lipids_g?.value ?? null,
            meals: sortSlots(day.slots).map((s) => ({ time: s.time, label: s.label, main: referenceOption(s)?.name ?? "—", alternatives: s.options.length - 1 })),
          };
        }),
      };
    }

    return {
      date: grp.date, title, isConsult,
      appointment: grp.appointment ? { kind: grp.appointment.kind, status: grp.appointment.status, modality: grp.appointment.modality, startsAt: grp.appointment.startsAt } : null,
      notes: grp.notes.map((n) => ({ id: n.id, kind: n.kind, title: n.title, content: n.content, private: n.private, occurredAt: n.occurredAt })),
      assessment, target, diet,
    };
  });
  return out.reverse(); // mais recente primeiro
}
