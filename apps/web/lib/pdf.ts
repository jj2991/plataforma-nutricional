/**
 * PDF do plano alimentar. Edite aqui o layout, cabeçalho e rodapé (modelos de documento).
 */
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { BRAND } from "./brand";
import { itemText, computeSlot, describeQuantity, fmt, sortSlots, type PlanDocument, type Totals } from "@porcao/core";

export async function renderPlanPdf(v: { patientName: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals>; brand?: string; footer?: string; draft?: boolean; planName?: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 42, info: { Title: `Plano alimentar — ${v.patientName}` } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
  const brand = BRAND.colors.greenDark;
  // Cabeçalho: faixa azul-marinho com o logo verde
  doc.rect(0, 0, doc.page.width, 92).fill(BRAND.colors.navy);
  const logo = path.join(process.cwd(), "public", BRAND.logo.green);
  if (existsSync(logo)) doc.image(logo, 42, 20, { height: 52 });
  doc.fillColor("#ffffff").fontSize(16).text(`Plano alimentar — ${v.patientName}`, 150, 28, { width: doc.page.width - 192 });
  const sub = v.draft ? `${v.planName ? `${v.planName} · ` : ""}rascunho de ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : `${v.planName ? `${v.planName} · ` : ""}versão ${v.versionNumber} · vigente desde ${new Date(v.validFrom + "T12:00").toLocaleDateString("pt-BR")}`;
  doc.fillColor("#d9dcee").fontSize(9).text(`${sub}${v.brand ? ` · ${v.brand}` : ""}`, 150, 52);
  doc.rect(0, 92, doc.page.width, 4).fill(BRAND.colors.green);
  doc.x = 42; doc.y = 116;
  v.document.days.forEach((d, di) => {
    if (v.document.days.length > 1 || d.name.trim()) doc.fillColor(brand).fontSize(13).text(d.name.trim() || `Cardápio ${di + 1}`);
    const t = v.totalsByDay[d.id];
    if (v.document.showNutrientsToPatient && t) doc.fillColor("#555").fontSize(8).text(`${fmt(t.energy_kcal.value)} kcal · P ${fmt(t.protein_g.value, 1)} g · C ${fmt(t.carbohydrate_g.value, 1)} g · L ${fmt(t.lipids_g.value, 1)} g`);
    doc.moveDown(0.3);
    for (const s of sortSlots(d.slots)) {
      if (doc.y > 740) doc.addPage();
      doc.fillColor(BRAND.colors.navy).fontSize(11).text(`${s.time}  ${s.label}`, { underline: false });
      s.options.forEach((o, idx) => {
        if (s.options.length > 1) doc.fillColor(brand).fontSize(9).text(idx === 0 ? `Opção 1: ${o.name}` : `ou Opção ${idx + 1} (substituição): ${o.name}`);
        for (const i of o.items) { const x = itemText(i); doc.fillColor("#222").fontSize(10).text(`•  ${x.text}${x.quantity ? ` — ${x.quantity}` : ""}`, { indent: 10 }); }
        if (o.notes) doc.fillColor("#555").fontSize(8).text(o.notes, { indent: 10 });
      });
      if (s.notes) doc.fillColor("#555").fontSize(8).text(`Observação: ${s.notes}`, { indent: 10 });
      if (v.document.showNutrientsToPatient) doc.fillColor("#777").fontSize(7).text(`${fmt(computeSlot(s).energy_kcal.value)} kcal (opção 1)`, { indent: 10 });
      doc.moveDown(0.4);
    }
    doc.moveDown();
  });
  if (v.document.guidance) { doc.fillColor(brand).fontSize(12).text("Orientações"); doc.fillColor("#222").fontSize(10).text(v.document.guidance); }
  doc.fontSize(7).fillColor("#888").text(v.footer ?? "Documento gerado a partir da versão publicada pelo nutricionista.", 42, 800, { align: "center" });
  doc.end();
  return done;
}
