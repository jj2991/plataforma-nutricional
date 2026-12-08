import { eq } from "drizzle-orm";
import { db } from "../src/client";
import { foods } from "../src/schema";
import { actorFromUser } from "../src/services/context";
import { createUser } from "../src/services/auth";

export async function nutritionist(email = `nutri-${Math.random().toString(36).slice(2)}@teste.dev`) {
  const u = await createUser({ email, name: "Nutri Teste", role: "nutritionist", password: "senha-segura-1" });
  return (await actorFromUser(u.id))!;
}
export async function taco(ref: number) {
  const f = await db.query.foods.findFirst({ where: (t, { and }) => and(eq(t.sourceCode, "TACO"), eq(t.sourceRef, String(ref))) });
  if (!f) throw new Error("TACO " + ref);
  return f;
}
