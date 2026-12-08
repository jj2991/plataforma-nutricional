import { storage } from "@porcao/db/services";
export const dynamic = "force-dynamic";
/** Entrega arquivo privado somente com link assinado e válido (expira em minutos). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = new URL(req.url).searchParams;
  try {
    const { file, data } = await storage.readSignedFile(id, u.get("u") ?? "", Number(u.get("e")), u.get("s") ?? "");
    return new Response(new Uint8Array(data), { headers: { "content-type": file.mime, "cache-control": "private, no-store" } });
  } catch {
    return new Response("Link expirado ou sem permissão", { status: 403 });
  }
}
