import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "../client";
import { accessTokens, sessions, users } from "../schema";
import { actorFromUser, Forbidden, Invalid, type Actor } from "./context";
import { hashPassword, newToken, sha256, verifyPassword } from "./security";

const SESSION_DAYS = 30;

/** Entra com e-mail ou nome de usuário. */
export async function login(identifier: string, password: string): Promise<{ token: string; actor: Actor } | null> {
  const id = identifier.trim().toLowerCase();
  const u = await db.query.users.findFirst({ where: or(eq(users.email, id), eq(users.username, id)) });
  if (!u || !u.active || !verifyPassword(password, u.passwordHash)) return null;
  const actor = await actorFromUser(u.id);
  if (!actor && u.role === "patient") throw new Forbidden("Seu acesso ao aplicativo está desativado. Fale com o seu nutricionista.");
  if (!actor) return null;
  const token = newToken();
  await db.insert(sessions).values({ id: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) });
  return { token, actor };
}

export async function actorFromToken(token: string | undefined | null): Promise<Actor | null> {
  if (!token) return null;
  const s = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())) });
  return s ? actorFromUser(s.userId) : null;
}

export async function logout(token: string) {
  await db.delete(sessions).where(eq(sessions.id, sha256(token)));
}

export async function createUser(v: { email: string; name: string; role: Actor["role"]; password?: string; nutritionistId?: string; canSeeFinance?: boolean }) {
  const [u] = await db.insert(users).values({
    email: v.email.trim().toLowerCase(),
    name: v.name,
    role: v.role,
    passwordHash: v.password ? hashPassword(v.password) : null,
    nutritionistId: v.nutritionistId ?? null,
    canSeeFinance: v.canSeeFinance ?? false,
  }).returning();
  return u;
}

/** Gera token de uso único (convite = primeiro acesso; reset = recuperação). */
export async function issueToken(userId: string, purpose: "invite" | "reset", hours = 72) {
  const token = newToken();
  await db.insert(accessTokens).values({ id: sha256(token), userId, purpose, expiresAt: new Date(Date.now() + hours * 36e5) });
  return token;
}

export async function redeemToken(token: string, newPassword: string) {
  if (newPassword.length < 8) throw new Invalid("A senha deve ter ao menos 8 caracteres");
  const t = await db.query.accessTokens.findFirst({
    where: and(eq(accessTokens.id, sha256(token)), isNull(accessTokens.usedAt), gt(accessTokens.expiresAt, new Date())),
  });
  if (!t) throw new Invalid("Link inválido ou expirado");
  await db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, t.userId));
  await db.update(accessTokens).set({ usedAt: new Date() }).where(eq(accessTokens.id, t.id));
  await db.delete(sessions).where(eq(sessions.userId, t.userId));
  return t.userId;
}

export async function requestPasswordReset(email: string): Promise<string | null> {
  const u = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()) });
  if (!u) return null; // resposta igual para não revelar e-mails cadastrados
  return issueToken(u.id, "reset", 2);
}
