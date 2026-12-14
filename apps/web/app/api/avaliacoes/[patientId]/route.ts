import { patientsSvc } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { compareAssessments } from "@/lib/assessment-compare";
import { renderAssessmentComparisonPdf } from "@/lib/pdf-avaliacao";

export const dynamic = "force-dynamic";
/**
 * PDF da comparação de avaliações. ?ids=a,b,c escolhe as avaliações; &dl=1 baixa em vez de abrir.
 * Abre com o nutricionista logado ou por link assinado (&e=…&s=…) enviado ao paciente.
 */
export async function GET(req: Request, ctx: { params: Promise<{ patientId: string }> }) {
  const { patientId } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const ids = (q.get("ids") ?? "").split(",").filter(Boolean);
  const e = q.get("e"), s = q.get("s");
  try {
    const actor = e && s ? null : await currentActor();
    if (!actor && !(e && s)) return new Response("Faça login", { status: 401 });
    const data = await patientsSvc.assessmentsForPdf(actor, patientId, ids, e && s ? { exp: Number(e), sig: s } : undefined);
    if (!data.assessments.length) return new Response("Nenhuma avaliação escolhida", { status: 422 });
    const c = compareAssessments(data.assessments as never, data.patient);
    const pdf = await renderAssessmentComparisonPdf({ patientName: data.patient.fullName, c, professional: data.professional });
    const name = `${c.dates.length === 1 ? "avaliacao-fisica" : "comparacao-avaliacoes"}-${c.dates.at(-1)}.pdf`;
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "cache-control": "private, no-store", "content-disposition": `${q.get("dl") ? "attachment" : "inline"}; filename="${name}"` } });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    if (status === 500) console.error(err);
    return new Response(status === 500 ? "Erro ao gerar o PDF" : (err as Error).message, { status });
  }
}
