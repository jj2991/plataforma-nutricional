import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Actor } from "@porcao/db/services";

export const SESSION_COOKIE = "porcao_sessao";

/** Sessão por cookie (web) ou Bearer (app Expo). */
export async function currentActor(): Promise<Actor | null> {
  const h = await headers();
  const bearer = h.get("authorization")?.replace(/^Bearer\s+/i, "");
  const c = (await cookies()).get(SESSION_COOKIE)?.value;
  return auth.actorFromToken(bearer || c);
}

export async function requireActor(roles?: Actor["role"][]): Promise<Actor> {
  const a = await currentActor();
  if (!a) redirect("/entrar");
  if (roles && !roles.includes(a.role)) redirect(a.role === "patient" ? "/paciente" : "/");
  return a;
}
