/**
 * PDF do plano alimentar. Edite aqui o layout, cabeçalho e rodapé (modelos de documento).
 */
import PDFDocument from "pdfkit";
import { computeSlot, describeQuantity, fmt, sortSlots, type PlanDocument, type Totals } from "@porcao/core";

export async function renderPlanPdf(v: { patientName: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals>; brand?: string; footer?: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 42, info: { Title: `Plano alimentar — ${v.patientName}` } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
  const brand = "#0f766e";
  doc.fillColor(brand).fontSize(18).text(v.brand ?? "Porção", { continued: false });
  doc.fillColor("#111").fontSize(14).text(`Plano alimentar — ${v.patientName}`);
  doc.fontSize(9).fillColor("#555").text(`Versão ${v.versionNumber} · vigente desde ${new Date(v.validFrom + "T12:00").toLocaleDateString("pt-BR")}`);
  doc.moveDown();
  for (const d of v.document.days) {
    doc.fillColor(brand).fontSize(13).text(d.name);
    const t = v.totalsByDay[d.id];
    if (v.document.showNutrientsToPatient && t) doc.fillColor("#555").fontSize(8).text(`${fmt(t.energy_kcal.value)} kcal · P ${fmt(t.protein_g.value, 1)} g · C ${fmt(t.carbohydrate_g.value, 1)} g · L ${fmt(t.lipids_g.value, 1)} g`);
    doc.moveDown(0.3);
    for (const s of sortSlots(d.slots)) {
      if (doc.y > 740) doc.addPage();
      doc.fillColor("#111").fontSize(11).text(`${s.time}  ${s.label}`, { underline: false });
      s.options.forEach((o, idx) => {
        if (s.options.length > 1) doc.fillColor(brand).fontSize(9).text(idx === 0 ? `Opção 1: ${o.name}` : `ou Opção ${idx + 1} (substituição): ${o.name}`);
        for (const i of o.items) doc.fillColor("#222").fontSize(10).text(`•  ${i.food.name}${i.food.brand ? ` (${i.food.brand})` : ""} — ${describeQuantity(i)}`, { indent: 10 });
        if (o.notes) doc.fillColor("#555").fontSize(8).text(o.notes, { indent: 10 });
      });
      if (v.document.showNutrientsToPatient) doc.fillColor("#777").fontSize(7).text(`${fmt(computeSlot(s).energy_kcal.value)} kcal (opção 1)`, { indent: 10 });
      doc.moveDown(0.4);
    }
    doc.moveDown();
  }
  if (v.document.guidance) { doc.fillColor(brand).fontSize(12).text("Orientações"); doc.fillColor("#222").fontSize(10).text(v.document.guidance); }
  doc.fontSize(7).fillColor("#888").text(v.footer ?? "Documento gerado a partir da versão publicada pelo nutricionista.", 42, 800, { align: "center" });
  doc.end();
  return done;
}
