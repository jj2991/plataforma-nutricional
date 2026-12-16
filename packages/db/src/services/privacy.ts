/** Controles do responsável: exportação dos dados do paciente, retenção e anonimização. */
import { eq } from "drizzle-orm";
import { db } from "../client";
import { anamneses, assessments, diaryEntries, patients, planVersions, records, targets, messages, auditLog } from "../schema";
import { assertPatientAccess, audit, requireNutritionist, type Actor } from "./context";
import { decrypt, encrypt } from "./security";

export async function exportPatient(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  const p = await assertPatientAccess(actor, patientId, { clinical: true });
  await audit(actor, "export", "patient", patientId, patientId);
  const [an, as, rc, tg, pv, di, ms] = await Promise.all([
    db.select().from(anamneses).where(eq(anamneses.patientId, patientId)),
    db.select().from(assessments).where(eq(assessments.patientId, patientId)),
    db.select().from(records).where(eq(records.patientId, patientId)),
    db.select().from(targets).where(eq(targets.patientId, patientId)),
    db.select().from(planVersions).where(eq(planVersions.patientId, patientId)),
    db.select().from(diaryEntries).where(eq(diaryEntries.patientId, patientId)),
    db.select().from(messages).where(eq(messages.patientId, patientId)),
  ]);
  const { cpfEncrypted, cpfHash, appPasswordEnc, ...rest } = p;
  return { exportedAt: new Date().toISOString(), patient: { ...rest, cpf: cpfEncrypted ? decrypt(cpfEncrypted) : null }, anamneses: an, assessments: as, records: rc, targets: tg, planVersions: pv, diary: di, messages: ms };
}

/** Anonimiza identificação mantendo dados clínicos agregados (fim do prazo de retenção). */
export async function anonymize(actor: Actor, patientId: string) {
  requireNutritionist(actor);
  await assertPatientAccess(actor, patientId, { clinical: true });
  await db.update(patients).set({ fullName: "Paciente anonimizado", email: `anon-${patientId}@invalid`, mobile: "00000000000", cpfEncrypted: encrypt("00000000000"), cpfHash: `anon-${patientId}`, appLogin: null, appPasswordEnc: null, archived: true, userId: null }).where(eq(patients.id, patientId));
  await audit(actor, "anonymize", "patient", patientId, patientId);
}
export { auditLog };
