import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../client";
import { files, patients } from "../schema";
import { assertPatientAccess, Forbidden, Invalid, NotFound, type Actor } from "./context";
import { signFileUrl, verifyFileSignature } from "./security";
import { actorFromUser } from "./context";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
const MAX = 10 * 1024 * 1024;

function root() {
  const env = process.env.STORAGE_DIR;
  return env ? path.resolve(/*turbopackIgnore: true*/ env) : path.join(process.cwd(), "storage");
}

/** Armazenamento privado em disco (trocar por S3 privado em produção: mesma interface). */
export async function saveFile(actor: Actor, patientId: string | null, data: Buffer, mime: string, originalName?: string, sharedWithPatient = false) {
  if (!ALLOWED.includes(mime)) throw new Invalid("Tipo de arquivo não permitido");
  if (data.length > MAX) throw new Invalid("Arquivo maior que 10 MB");
  if (patientId) await assertPatientAccess(actor, patientId, { patientMay: true });
  const key = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}`;
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data, { mode: 0o600 });
  const [f] = await db.insert(files).values({ ownerNutritionistId: actor.nutritionistId, patientId, storageKey: key, mime, size: data.length, originalName: originalName ?? null, uploadedBy: actor.id, sharedWithPatient: sharedWithPatient || actor.role === "patient" }).returning();
  return f;
}

async function canRead(actor: Actor, fileId: string) {
  const f = await db.query.files.findFirst({ where: eq(files.id, fileId) });
  if (!f) throw new NotFound();
  if (actor.role === "nutritionist" && f.ownerNutritionistId === actor.id) return f;
  if (actor.role === "patient" && f.patientId === actor.patientId && f.sharedWithPatient) return f;
  if (actor.role === "secretary" && f.ownerNutritionistId === actor.nutritionistId && !f.patientId) return f;
  throw new Forbidden();
}

/** Gera link temporário (5 min) após checar permissão. */
export async function fileUrl(actor: Actor, fileId: string) {
  const f = await canRead(actor, fileId);
  // Imagens ilustrativas do paciente fictício ficam em apps/web/public (sem dado real).
  if (f.storageKey.startsWith("public:")) return f.storageKey.slice("public:".length);
  return signFileUrl(fileId, actor.id);
}

export async function readSignedFile(fileId: string, userId: string, exp: number, sig: string) {
  if (!verifyFileSignature(fileId, userId, exp, sig)) throw new Forbidden("Link expirado ou inválido");
  const actor = await actorFromUser(userId);
  if (!actor) throw new Forbidden();
  const f = await canRead(actor, fileId);
  if (f.storageKey.startsWith("public:")) throw new NotFound();
  return { file: f, data: await readFile(path.join(root(), f.storageKey)) };
}
export { patients };
