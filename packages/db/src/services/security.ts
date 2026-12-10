import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import "../env";

function key(): Buffer {
  const k = process.env.DATA_ENCRYPTION_KEY;
  if (!k) throw new Error("DATA_ENCRYPTION_KEY não configurada (veja .env.example)");
  const b = Buffer.from(k, "base64");
  if (b.length !== 32) throw new Error("DATA_ENCRYPTION_KEY deve ter 32 bytes em base64");
  return b;
}

/** AES-256-GCM: iv.tag.ciphertext em base64url */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function decrypt(token: string): string {
  const [iv, tag, enc] = token.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
export function hmac(v: string): string {
  return createHmac("sha256", key()).update(v).digest("hex");
}
export function sha256(v: string): string {
  return createHash("sha256").update(v).digest("hex");
}
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${h.toString("base64")}`;
}
export function verifyPassword(pw: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [, s, h] = stored.split("$");
  const calc = scryptSync(pw, Buffer.from(s, "base64"), 64);
  const exp = Buffer.from(h, "base64");
  return calc.length === exp.length && timingSafeEqual(calc, exp);
}
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Links temporários de arquivos: assinatura HMAC com expiração. */
export function signFileUrl(fileId: string, userId: string, ttlSec = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = createHmac("sha256", process.env.FILE_URL_SECRET ?? "dev").update(`${fileId}.${userId}.${exp}`).digest("base64url");
  return `/api/files/${fileId}?u=${userId}&e=${exp}&s=${sig}`;
}
export function verifyFileSignature(fileId: string, userId: string, exp: number, sig: string): boolean {
  if (exp < Date.now() / 1000) return false;
  const ok = createHmac("sha256", process.env.FILE_URL_SECRET ?? "dev").update(`${fileId}.${userId}.${exp}`).digest("base64url");
  return ok.length === sig.length && timingSafeEqual(Buffer.from(ok), Buffer.from(sig));
}

/** Link do PDF de comparação de avaliações para mandar ao paciente (abre sem login até expirar). */
export function signAssessmentPdf(patientId: string, ids: string, ttlSec = 30 * 86400) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = createHmac("sha256", process.env.FILE_URL_SECRET ?? "dev").update(`aval.${patientId}.${ids}.${exp}`).digest("base64url");
  return { exp, sig };
}
export function verifyAssessmentPdf(patientId: string, ids: string, exp: number, sig: string): boolean {
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const ok = createHmac("sha256", process.env.FILE_URL_SECRET ?? "dev").update(`aval.${patientId}.${ids}.${exp}`).digest("base64url");
  return ok.length === sig.length && timingSafeEqual(Buffer.from(ok), Buffer.from(sig));
}
