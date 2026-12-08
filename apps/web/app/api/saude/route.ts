import { sql } from "drizzle-orm";
import { db } from "@porcao/db";

export const dynamic = "force-dynamic";
/** Verificação de saúde: diz se o banco está configurado e com dados, sem expor segredos. */
export async function GET() {
  const banco = !!(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  if (!banco) return Response.json({ ok: false, banco: "não configurado (conecte o Neon e faça Redeploy)" }, { status: 503 });
  try {
    const r = await db.execute(sql`select (select count(*) from foods)::int as alimentos, (select count(*) from users)::int as usuarios`);
    const row = r.rows[0] as { alimentos: number; usuarios: number };
    return Response.json({ ok: row.alimentos > 0 && row.usuarios > 0, banco: "conectado", ...row });
  } catch (e) {
    return Response.json({ ok: false, banco: "erro ao consultar (migrações não aplicadas?)" }, { status: 503 });
  }
}
