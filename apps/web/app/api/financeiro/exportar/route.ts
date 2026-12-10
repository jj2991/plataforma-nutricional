import { clinic, settingsSvc } from "@porcao/db/services";
import { currentActor } from "@/lib/server";
import { MESES, renderFinancePdf, renderFinanceXlsx } from "@/lib/finance-docs";

export const dynamic = "force-dynamic";
/** Controle anual (?ano=2026) ou mensal (?ano=2026&mes=12) em PDF (?formato=pdf) ou Excel (?formato=xlsx). */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor || actor.role === "patient") return new Response("Faça login", { status: 401 });
  const q = new URL(req.url).searchParams;
  const year = Number(q.get("ano")) || new Date().getFullYear();
  const month = Number(q.get("mes")) || null;
  if (month != null && (month < 1 || month > 12)) return new Response("Mês inválido", { status: 422 });
  try {
    const f = await clinic.financeYear(actor, year);
    const entries = month ? f.entries.filter((e) => Number(e.entryDate.slice(5, 7)) === month) : f.entries;
    const total = month ? f.months[month - 1] : f.total;
    const pro = actor.role === "nutritionist" ? await settingsSvc.professionalData(actor) : null;
    const report = { year, month, total, months: f.months, entries, professional: pro?.fullName || undefined };
    const base = `financeiro-${year}${month ? `-${String(month).padStart(2, "0")}-${MESES[month - 1].toLowerCase()}` : ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (q.get("formato") === "xlsx") {
      const buf = await renderFinanceXlsx(report);
      return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${base}.xlsx"`, "cache-control": "no-store" } });
    }
    const buf = await renderFinancePdf(report);
    return new Response(new Uint8Array(buf), { headers: { "content-type": "application/pdf", "content-disposition": `${q.get("baixar") === "1" ? "attachment" : "inline"}; filename="${base}.pdf"`, "cache-control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: (e as { status?: number }).status ?? 500 });
  }
}
