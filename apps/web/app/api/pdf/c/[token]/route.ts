import { plans } from "@porcao/db/services";
import { renderPlanPdf } from "@/lib/pdf";
import { pdfFileName } from "@/lib/pdf-name";

export const dynamic = "force-dynamic";
/** Link enviado ao paciente por WhatsApp/e-mail: assinado e com validade (não precisa de login). */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const ref = plans.verifyShareToken(token);
  if (!ref) return new Response("Link inválido ou vencido. Peça um novo ao seu nutricionista.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  try {
    const s = await plans.pdfSource(ref);
    const view = plans.patientView(s);
    const pdf = await renderPlanPdf({ ...view });
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${pdfFileName(s.patientName)}"`, "cache-control": "private, no-store", "x-robots-tag": "noindex" } });
  } catch {
    return new Response("Plano não encontrado.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}
