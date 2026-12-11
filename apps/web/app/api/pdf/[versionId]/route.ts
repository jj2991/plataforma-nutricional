import { plans } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { renderPlanPdf } from "@/lib/pdf";

export const dynamic = "force-dynamic";
/** PDF exatamente com as quantidades da versão publicada (mesmo documento que o app mostra). */
export async function GET(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const actor = await currentActor();
  if (!actor) return new Response("Faça login", { status: 401 });
  const { versionId } = await ctx.params;
  try {
    const v = await plans.getVersion(actor, versionId);
    const src = await plans.pdfSource({ versionId: v.id });
    const view = actor.role === "patient" ? plans.patientView(src) : src;
    const pdf = await renderPlanPdf(view);
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="plano-v${v.versionNumber}.pdf"` } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
