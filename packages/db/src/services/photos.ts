import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../client";
import { assessments, files, photos } from "../schema";
import { assertPatientAccess, type Actor } from "./context";
import { fileUrl } from "./storage";

type Eval = typeof assessments.$inferSelect;

function fatPct(a?: Eval | null) {
  if (!a) return null;
  const r = a.result as { skinfold?: { status: string; bodyFatPct?: number }; jp7?: { status: string; bodyFatPct?: number }; imported?: { bodyFatPct?: number } } | null;
  const v = r?.skinfold?.status === "completa" ? r.skinfold.bodyFatPct : r?.jp7?.status === "completa" ? r.jp7.bodyFatPct : a.bioimpedance?.bodyFatPct ?? r?.imported?.bodyFatPct;
  return v ?? null;
}

/**
 * Antes e depois: a primeira e a última foto enviadas (de frente, quando houver),
 * com peso e % de gordura da avaliação mais próxima de cada data.
 * O paciente só vê fotos compartilhadas com ele.
 */
export async function beforeAfter(actor: Actor, patientId: string, opts: { asPatient?: boolean } = {}) {
  await assertPatientAccess(actor, patientId, { clinical: true, patientMay: true });
  const rows = await db
    .select({ photo: photos, file: files })
    .from(photos)
    .innerJoin(files, eq(files.id, photos.fileId))
    .where(and(eq(photos.patientId, patientId), eq(photos.consent, true)))
    .orderBy(asc(photos.takenOn), asc(photos.createdAt));
  const visible = actor.role === "patient" || opts.asPatient ? rows.filter((r) => r.file.sharedWithPatient) : rows;
  if (visible.length < 2) return null;
  const front = visible.filter((r) => r.photo.position === "frente");
  const pool = front.length >= 2 ? front : visible;
  const first = pool[0];
  const last = pool[pool.length - 1];
  if (first.photo.takenOn === last.photo.takenOn) return null;

  const evals = await db.select().from(assessments).where(and(eq(assessments.patientId, patientId), isNull(assessments.deletedAt))).orderBy(asc(assessments.date));
  const near = (day: string) => {
    let best: Eval | null = null;
    let bestDiff = Infinity;
    for (const a of evals) {
      const diff = Math.abs(new Date(a.date).getTime() - new Date(day).getTime());
      if (diff < bestDiff && diff <= 15 * 864e5) { best = a; bestDiff = diff; }
    }
    return best;
  };
  const side = async (r: (typeof pool)[number]) => {
    const a = near(r.photo.takenOn);
    return { photoId: r.photo.id, takenOn: r.photo.takenOn, position: r.photo.position, url: await fileUrl(actor, r.file.id), weightKg: a?.weightKg ?? null, fatPct: fatPct(a) };
  };
  const before = await side(first);
  const after = await side(last);
  const days = Math.round((new Date(after.takenOn).getTime() - new Date(before.takenOn).getTime()) / 864e5);
  const d = (x: number | null, y: number | null) => (x != null && y != null ? Math.round((y - x) * 10) / 10 : null);
  return { before, after, days, totalPhotos: visible.length, delta: { weightKg: d(before.weightKg, after.weightKg), fatPct: d(before.fatPct, after.fatPct) } };
}
