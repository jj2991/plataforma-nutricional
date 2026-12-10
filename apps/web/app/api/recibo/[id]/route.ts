import { clinic } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { renderReceiptPdf } from "@/lib/finance-docs";

export const dynamic = "force-dynamic";
/** Recibo de um lançamento de receita. ?baixar=1 baixa o arquivo; sem ele, abre no navegador. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor || actor.role === "patient") return new Response("Faça login", { status: 401 });
  const { id } = await ctx.params;
  try {
    const r = await clinic.receiptData(actor, id);
    const buf = await renderReceiptPdf(r);
    const nome = `recibo-${String(r.number).padStart(4, "0")}.pdf`;
    const baixar = new URL(req.url).searchParams.get("baixar") === "1";
    return new Response(new Uint8Array(buf), { headers: { "content-type": "application/pdf", "content-disposition": `${baixar ? "attachment" : "inline"}; filename="${nome}"`, "cache-control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
