import { plans } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { renderPlanPdf } from "@/lib/pdf";
import { pdfFileName } from "@/lib/pdf-name";

export const dynamic = "force-dynamic";
/** PDF de um plano (última versão publicada; sem versão, o rascunho). ?baixar=1 salva o arquivo. */
export async function GET(req: Request, ctx: { params: Promise<{ planId: string }> }) {
  const actor = await currentActor();
  if (!actor) return new Response("Faça login", { status: 401 });
  const { planId } = await ctx.params;
  try {
    await plans.getPlan(actor, planId); // confere o acesso
    const s = await plans.pdfSource({ planId });
    const pdf = await renderPlanPdf(s);
    const disp = new URL(req.url).searchParams.get("baixar") ? "attachment" : "inline";
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `${disp}; filename="${pdfFileName(s.patientName)}"`, "cache-control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
