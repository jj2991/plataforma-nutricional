/**
 * PDF do plano alimentar. Edite aqui o layout, cabeçalho e rodapé (modelos de documento).
 * Cabeçalho: "Plano alimentar", o nome do paciente e os dados do nutricionista (Configurações › Dados profissionais).
 * Cada refeição é um bloco (horário, nome, alimentos em duas colunas e observação) que não se parte entre páginas.
 */
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { BRAND } from "./brand";
import { itemText, computeSlot, fmt, sortSlots, type MealSlot, type PlanDocument, type Totals } from "@porcao/core";

export interface PdfProfessional { fullName?: string; crn?: string; phone?: string; instagram?: string; email?: string }
export interface PlanPdfInput {
  patientName: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals>;
  footer?: string; draft?: boolean; planName?: string; professional?: PdfProfessional | null;
}

const M = 42; // margem
const INK = "#1f2235", MUTED = "#5b6075", SOFT = "#8a8fa3", LINE = "#e3e5ee", TINT = "#f3f7f3";
const R = "Helvetica", B = "Helvetica-Bold";

export const instagramHandle = (v?: string) => {
  const h = (v ?? "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@+/, "");
  return h ? `@${h}` : "";
};
const join = (xs: (string | undefined | null)[], sep = "  ·  ") => xs.map((x) => (x ?? "").trim()).filter(Boolean).join(sep);

export async function renderPlanPdf(v: PlanPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: M, bufferPages: true, info: { Title: `Plano alimentar — ${v.patientName}`, Author: v.professional?.fullName || undefined } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
  const W = doc.page.width, H = doc.page.height;
  const right = W - M, width = right - M;
  const bottom = H - 56; // espaço do rodapé
  const pro = v.professional ?? {};
  const proLine1 = join([pro.fullName, pro.crn ? (/crn/i.test(pro.crn) ? pro.crn : `CRN ${pro.crn}`) : ""]);
  const proLine2 = join([pro.phone, instagramHandle(pro.instagram), pro.email]);

  // ── Cabeçalho (só na 1ª página) ──
  const headH = 118;
  doc.rect(0, 0, W, headH).fill(BRAND.colors.navy);
  const logo = path.join(process.cwd(), "public", BRAND.logo.green);
  if (existsSync(logo)) doc.image(logo, M, 30, { height: 56 });
  const tx = 150, tw = right - tx;
  doc.font(B).fillColor("#ffffff").fontSize(21).text("Plano alimentar", tx, 24, { width: tw, lineBreak: false });
  doc.font(R).fillColor("#ffffff").fontSize(13).text(v.patientName, tx, 51, { width: tw, lineBreak: false, ellipsis: true });
  if (proLine1) doc.font(B).fillColor("#cfe8d2").fontSize(9).text(proLine1, tx, 76, { width: tw, lineBreak: false, ellipsis: true });
  if (proLine2) doc.font(R).fillColor("#d9dcee").fontSize(9).text(proLine2, tx, proLine1 ? 90 : 76, { width: tw, lineBreak: false, ellipsis: true });
  doc.rect(0, headH, W, 4).fill(BRAND.colors.green);
  let y = headH + 26;

  const ensure = (h: number) => { if (y + h > bottom) { doc.addPage(); y = M; } };

  // Colunas dos alimentos: descrição (esquerda) e quantidade (direita)
  const bulletX = M + 14, textX = M + 24, qtyW = 150, textW = width - 24 - qtyW - 10, qtyX = right - qtyW;
  const itemH = (t: { text: string; quantity: string | null }) => {
    doc.font(R).fontSize(10);
    const a = doc.heightOfString(t.text, { width: t.quantity ? textW : width - 24 });
    const b = t.quantity ? doc.heightOfString(t.quantity, { width: qtyW }) : 0;
    return Math.max(a, b) + 5;
  };
  const noteH = (s: string) => { doc.font(R).fontSize(9); return doc.heightOfString(s, { width: width - 20 }) + 12; };
  const slotNotes = (s: MealSlot) => (s.notes?.trim() ? `Observação: ${s.notes.trim()}` : "");

  function mealHeight(s: MealSlot) {
    let h = 30; // linha do horário + filete
    s.options.forEach((o, idx) => {
      if (s.options.length > 1) h += idx === 0 ? 16 : 22;
      for (const i of o.items) h += itemH(itemText(i));
      if (o.notes?.trim()) h += noteH(o.notes.trim());
    });
    if (!s.options.length) h += 16;
    if (slotNotes(s)) h += noteH(slotNotes(s)) + 4;
    return h + 14;
  }

  function drawMeal(s: MealSlot) {
    const h = mealHeight(s);
    ensure(Math.min(h, bottom - M)); // bloco inteiro na mesma página (se couber numa página)
    // Horário em "pílula" + nome da refeição
    doc.font(B).fontSize(10);
    const pillW = doc.widthOfString(s.time) + 16;
    doc.roundedRect(M, y, pillW, 18, 9).fill(BRAND.colors.navy);
    doc.fillColor("#ffffff").text(s.time, M, y + 4.5, { width: pillW, align: "center", lineBreak: false });
    doc.font(B).fontSize(12.5).fillColor(INK).text(s.label, M + pillW + 10, y + 2.5, { width: width - pillW - 110, lineBreak: false, ellipsis: true });
    if (v.document.showNutrientsToPatient && s.options.length) doc.font(R).fontSize(8.5).fillColor(SOFT).text(`${fmt(computeSlot(s).energy_kcal.value)} kcal`, right - 100, y + 5, { width: 100, align: "right", lineBreak: false });
    y += 24;
    doc.moveTo(M, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
    y += 6;
    if (!s.options.length) { doc.font(R).fontSize(10).fillColor(SOFT).text("Livre / a combinar", textX, y); y += 16; }
    s.options.forEach((o, idx) => {
      if (s.options.length > 1) {
        if (idx > 0) y += 6;
        doc.font(B).fontSize(9).fillColor(BRAND.colors.greenDark).text(idx === 0 ? "OPÇÃO 1" : `OU OPÇÃO ${idx + 1} (SUBSTITUIÇÃO)`, M, y, { characterSpacing: 0.4, lineBreak: false });
        y += 16;
      }
      for (const i of o.items) {
        const t = itemText(i);
        const ih = itemH(t);
        ensure(ih);
        doc.circle(bulletX, y + 5.5, 1.8).fill(BRAND.colors.green);
        doc.font(R).fontSize(10).fillColor(INK).text(t.text, textX, y, { width: t.quantity ? textW : width - 24 });
        if (t.quantity) doc.font(B).fontSize(10).fillColor(MUTED).text(t.quantity, qtyX, y, { width: qtyW, align: "right" });
        y += ih;
      }
      if (o.notes?.trim()) drawNote(o.notes.trim());
    });
    const sn = slotNotes(s);
    if (sn) { y += 4; drawNote(sn); }
    y += 14;
  }
  function drawNote(text: string) {
    const nh = noteH(text);
    ensure(nh);
    doc.roundedRect(M + 8, y + 2, width - 8, nh - 4, 6).fill(TINT);
    doc.font(R).fontSize(9).fillColor(MUTED).text(text, M + 16, y + 7, { width: width - 24 });
    y += nh;
  }

  v.document.days.forEach((d, di) => {
    const named = v.document.days.length > 1 || d.name.trim();
    const t = v.totalsByDay[d.id];
    if (named || (v.document.showNutrientsToPatient && t)) {
      ensure(60);
      if (di > 0) y += 6;
      if (named) { doc.font(B).fontSize(15).fillColor(BRAND.colors.greenDark).text(d.name.trim() || `Cardápio ${di + 1}`, M, y, { width }); y = doc.y + 2; }
      if (v.document.showNutrientsToPatient && t) { doc.font(R).fontSize(9).fillColor(MUTED).text(`${fmt(t.energy_kcal.value)} kcal  ·  Proteínas ${fmt(t.protein_g.value, 1)} g  ·  Carboidratos ${fmt(t.carbohydrate_g.value, 1)} g  ·  Lipídios ${fmt(t.lipids_g.value, 1)} g`, M, y, { width }); y = doc.y + 2; }
      y += 10;
    }
    for (const s of sortSlots(d.slots)) drawMeal(s);
    y += 6;
  });

  const guidance = v.document.guidance?.trim();
  if (guidance) {
    doc.font(R).fontSize(10);
    ensure(Math.min(40 + doc.heightOfString(guidance, { width }), bottom - M));
    doc.font(B).fontSize(13).fillColor(BRAND.colors.greenDark).text("Orientações gerais", M, y, { width });
    y = doc.y + 6;
    doc.font(R).fontSize(10).fillColor(INK).text(guidance, M, y, { width, lineGap: 2 });
    y = doc.y;
  }

  // ── Rodapé em todas as páginas ──
  const range = doc.bufferedPageRange();
  const emitted = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p);
    doc.page.margins.bottom = 0; // o rodapé fica abaixo da margem: sem isso o pdfkit criaria outra página
    doc.moveTo(M, H - 44).lineTo(right, H - 44).lineWidth(0.5).strokeColor(LINE).stroke();
    const left = v.footer ?? join([proLine1, `emitido em ${emitted}`]);
    doc.font(R).fontSize(7.5).fillColor(SOFT).text(left, M, H - 36, { width: width - 80, lineBreak: false, ellipsis: true, height: 10 });
    doc.text(`página ${p - range.start + 1} de ${range.count}`, right - 80, H - 36, { width: 80, align: "right", lineBreak: false, height: 10 });
  }
  doc.end();
  return done;
}
