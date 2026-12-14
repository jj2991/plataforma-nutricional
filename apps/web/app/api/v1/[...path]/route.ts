import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth, storage } from "@porcao/db/services";
import { currentActor, SESSION_COOKIE } from "@/lib/server";
import { match, PUBLIC_ROUTES, ROUTES } from "@/lib/routes";

export const dynamic = "force-dynamic";

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const p = "/" + path.join("/");
  const url = new URL(req.url);
  try {
    // Login/logout tratam o cookie aqui
    if (req.method === "POST" && p === "/auth/login") {
      const b = await req.json();
      const r = await auth.login(b.email ?? "", b.password ?? "");
      if (!r) return NextResponse.json({ error: "E-mail ou senha incorretos" }, { status: 401 });
      (await cookies()).set(SESSION_COOKIE, r.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: auth.SESSION_DAYS * 86400 });
      return NextResponse.json({ token: r.token, actor: r.actor });
    }
    if (req.method === "POST" && p === "/auth/logout") {
      const c = (await cookies()).get(SESSION_COOKIE)?.value;
      if (c) await auth.logout(c);
      (await cookies()).delete(SESSION_COOKIE);
      return NextResponse.json({ ok: true });
    }
    // Upload multipart
    if (req.method === "POST" && p === "/files") {
      const actor = await currentActor();
      if (!actor) return NextResponse.json({ error: "Faça login" }, { status: 401 });
      if (actor.role === "patient") return NextResponse.json({ error: "No app você só visualiza seus dados." }, { status: 403 });
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Arquivo ausente" }, { status: 422 });
      const f = await storage.saveFile(actor, (form.get("patientId") as string) || actor.patientId || null, Buffer.from(await file.arrayBuffer()), file.type, file.name, form.get("shared") === "1");
      return NextResponse.json({ id: f.id });
    }
    const body = ["POST", "PUT", "PATCH"].includes(req.method) ? await req.json().catch(() => ({})) : null;
    const pub = match(PUBLIC_ROUTES, req.method, p);
    if (pub) return NextResponse.json((await PUBLIC_ROUTES[pub.key]({ actor: null, params: pub.params, body, query: url.searchParams, req })) ?? { ok: true });
    const m = match(ROUTES, req.method, p);
    if (!m) return NextResponse.json({ error: "Rota não encontrada" }, { status: 404 });
    const actor = await currentActor();
    if (!actor) return NextResponse.json({ error: "Faça login" }, { status: 401 });
    // Paciente só visualiza (pedido do Jorge, 11/12): qualquer gravação é do nutricionista
    if (actor.role === "patient" && req.method !== "GET") return NextResponse.json({ error: "No app você só visualiza seus dados. Alterações são feitas pelo seu nutricionista." }, { status: 403 });
    const out = await ROUTES[m.key]({ actor, params: m.params, body, query: url.searchParams, req });
    const res = NextResponse.json(out === undefined ? { ok: true } : out);
    // Sessão renovada a cada uso (cookie e banco): o app não pede login de novo ao ser fechado.
    const tok = (await cookies()).get(SESSION_COOKIE)?.value;
    if (tok && (await auth.touchSession(tok))) res.cookies.set(SESSION_COOKIE, tok, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: auth.SESSION_DAYS * 86400 });
    return res;
  } catch (e) {
    const err = e as Error & { status?: number; data?: unknown; issues?: unknown };
    const status = err.status ?? 500;
    if (status === 500) console.error(e);
    return NextResponse.json({ error: status === 500 ? "Erro interno" : err.message, data: err.data, issues: err.issues }, { status });
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
