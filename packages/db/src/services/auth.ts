import { and, eq, gt, isNull, isNotNull, or, sql } from "drizzle-orm";
import { db } from "../client";
import { accessTokens, patients, sessions, users } from "../schema";
import { actorFromUser, Forbidden, Invalid, type Actor } from "./context";
import { decrypt, hashPassword, newToken, sha256, verifyPassword } from "./security";

/** Continua logado ao fechar o app (pedido do Jorge, 14/12): sessão longa e renovada a cada uso. */
export const SESSION_DAYS = 365;

const DISABLED = "Seu acesso ao aplicativo está desativado. Fale com o seu nutricionista.";

/**
 * Entra com e-mail ou nome de usuário.
 * Paciente: login/senha manuais, se o nutricionista definiu (16/12); senão e-mail + CPF.
 * Paciente (pedido do Jorge, 14/12): login = e-mail do cadastro e senha = CPF do cadastro (com ou sem pontos).
 * Vale sempre o que está no cadastro agora: trocar o e-mail ou o CPF lá troca o login na hora.
 */
export async function login(identifier: string, password: string): Promise<{ token: string; actor: Actor } | null> {
  const id = identifier.trim().toLowerCase();
  const pat = await patientUser(id, password);
  let userId: string;
  if (pat) userId = pat;
  else {
    const u = await db.query.users.findFirst({ where: or(eq(users.email, id), eq(users.username, id)) });
    // Conta de paciente só entra pelo e-mail + CPF do cadastro (senha antiga não vale mais).
    if (!u || !u.active || u.role === "patient" || !verifyPassword(password, u.passwordHash)) return null;
    userId = u.id;
  }
  const actor = await actorFromUser(userId);
  if (!actor && pat) throw new Forbidden(DISABLED);
  if (!actor) return null;
  const token = newToken();
  await db.insert(sessions).values({ id: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) });
  return { token, actor };
}

/**
 * Paciente que entra com este login e esta senha: devolve a conta dele (criada na hora, se ainda não existir).
 * Login = login manual (Cadastro e acesso) ou, sem ele, o e-mail do cadastro.
 * Senha = senha manual ou, sem ela, o CPF do cadastro (pedido do Jorge, 14/12 e 16/12).
 */
async function patientUser(login: string, password: string): Promise<string | null> {
  if (!login || !password) return null;
  const list = await db.select().from(patients).where(and(
    or(eq(patients.appLogin, login), and(isNull(patients.appLogin), sql`lower(${patients.email}) = ${login}`)),
    isNull(patients.deletedAt), eq(patients.archived, false),
  ));
  const cpf = password.replace(/\D/g, "");
  const p = list.find((x) => {
    if (x.appPasswordEnc) { try { return decrypt(x.appPasswordEnc) === password; } catch { return false; } }
    if (!x.cpfEncrypted || cpf.length !== 11) return false;
    try { return decrypt(x.cpfEncrypted).replace(/\D/g, "") === cpf; } catch { return false; }
  });
  if (!p) return null;
  const userId = await ensurePatientUser(p);
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  return u?.active ? userId : null;
}

/** Garante a conta de login do paciente (sem senha própria: a senha é o CPF do cadastro). */
export async function ensurePatientUser(p: typeof patients.$inferSelect): Promise<string> {
  const email = (p.email ?? "").trim().toLowerCase();
  if (p.userId) {
    const u = await db.query.users.findFirst({ where: eq(users.id, p.userId) });
    if (u) {
      // Mantém o e-mail da conta igual ao do cadastro (se nenhuma outra conta usa esse e-mail).
      if (email && u.email !== email && !(await db.query.users.findFirst({ where: eq(users.email, email) }))) {
        await db.update(users).set({ email, name: p.fullName }).where(eq(users.id, u.id));
      }
      return u.id;
    }
  }
  const taken = email ? await db.query.users.findFirst({ where: eq(users.email, email) }) : null;
  const u = await createUser({ email: email && !taken ? email : `paciente-${p.id}@login.invalid`, name: p.fullName, role: "patient", nutritionistId: p.nutritionistId });
  await db.update(patients).set({ userId: u.id }).where(eq(patients.id, p.id));
  return u.id;
}

export async function actorFromToken(token: string | undefined | null): Promise<Actor | null> {
  if (!token) return null;
  const s = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())) });
  return s ? actorFromUser(s.userId) : null;
}

/** Renova a sessão quando faltar menos de 11 meses: quem usa o app não precisa entrar de novo. */
export async function touchSession(token: string): Promise<boolean> {
  const id = sha256(token);
  const s = await db.query.sessions.findFirst({ where: eq(sessions.id, id) });
  if (!s || s.expiresAt.getTime() > Date.now() + (SESSION_DAYS - 30) * 864e5) return false;
  await db.update(sessions).set({ expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) }).where(eq(sessions.id, id));
  return true;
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
