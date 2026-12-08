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
    const view = actor.role === "patient" ? plans.patientView(v) : v;
    const { patientsSvc } = await import("@porcao/db/services");
    const p = await patientsSvc.getPatient(actor, v.patientId);
    const pdf = await renderPlanPdf({ patientName: p.fullName, versionNumber: v.versionNumber, validFrom: v.validFrom, document: view.document, totalsByDay: view.totalsByDay });
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="plano-v${v.versionNumber}.pdf"` } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
