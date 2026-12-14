import { plans } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { renderPlanPdf } from "@/lib/pdf";
import { pdfFileName } from "@/lib/pdf-name";

export const dynamic = "force-dynamic";
/** PDF de um plano (última versão salva; sem versão, o rascunho). ?rascunho=1 mostra o que está na montagem agora; ?baixar=1 salva o arquivo (paginado em A4); sem ele, o plano sai corrido numa folha só. */
export async function GET(req: Request, ctx: { params: Promise<{ planId: string }> }) {
  const actor = await currentActor();
  if (!actor) return new Response("Faça login", { status: 401 });
  const { planId } = await ctx.params;
  try {
    await plans.getPlan(actor, planId); // confere o acesso
    const q = new URL(req.url).searchParams;
    const s = await plans.pdfSource({ planId, draft: !!q.get("rascunho") });
    const baixar = !!q.get("baixar");
    // Jorge (14/12): visualizar = plano corrido, sem quebra de folhas; salvar = A4 paginado
    const pdf = await renderPlanPdf(s, { continuous: !baixar });
    const disp = baixar ? "attachment" : "inline";
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `${disp}; filename="${pdfFileName(s.patientName)}"`, "cache-control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
