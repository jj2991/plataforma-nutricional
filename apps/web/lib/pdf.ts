/**
 * PDF do plano alimentar. Cabeçalho, rodapé e títulos vêm de lib/pdf-layout.ts (iguais em todos os PDFs).
 * Cabeçalho: "Plano alimentar", o nome do paciente e os dados do nutricionista (Configurações › Dados profissionais).
 * Cada cardápio começa numa página nova. Cada refeição é um bloco (horário, nome, alimentos e observações):
 * se não couber no resto da página, ela vai inteira para a próxima; se for maior que o espaço e o espaço for grande,
 * a quebra acontece entre as opções, com "(continuação)" no topo da página seguinte.
 */
import { itemText, computeSlot, fmt, slotHeading, sortSlots, type MealSlot, type PlanDocument, type Totals } from "@porcao/core";
import { COLOR, FONT, FOOTER_SPACE, M, crnText, drawFooters, drawHeader, emittedToday, instagramHandle, join, newPdf, sectionTitle } from "./pdf-layout";

export { instagramHandle };
export interface PdfProfessional { fullName?: string; crn?: string; phone?: string; instagram?: string; email?: string }
export interface PlanPdfInput {
  patientName: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals>;
  footer?: string; draft?: boolean; planName?: string; professional?: PdfProfessional | null;
}
export interface PlanPdfOptions {
  /** Jorge (14/12): para VISUALIZAR, o plano sai corrido numa folha só (sem quebra de páginas). Salvar/enviar continua paginado em A4. */
  continuous?: boolean;
}
/** Altura máxima de uma página de PDF (limite dos leitores: 200 polegadas). */
const MAX_PAGE_H = 14400;
const { R, B } = FONT;
const { ink: INK, muted: MUTED, soft: SOFT, line: LINE } = COLOR;

export async function renderPlanPdf(v: PlanPdfInput, opts: PlanPdfOptions = {}): Promise<Buffer> {
  const pro = v.professional ?? {};
  const title = `Plano alimentar — ${v.patientName}`;
  if (!opts.continuous) {
    const { doc, done } = newPdf({ title, author: pro.fullName });
    layoutPlan(doc, v, false);
    doc.end();
    return done;
  }
  // Corrido: 1ª passada mede a altura numa folha bem alta; a 2ª desenha numa folha do tamanho exato do conteúdo.
  const probe = newPdf({ title, author: pro.fullName, size: [595.28, MAX_PAGE_H] });
  const usedH = layoutPlan(probe.doc, v, true);
  probe.doc.end();
  await probe.done;
  const h = Math.min(MAX_PAGE_H, Math.max(841.89, Math.ceil(usedH + FOOTER_SPACE + 8)));
  const { doc, done } = newPdf({ title, author: pro.fullName, size: [595.28, h] });
  layoutPlan(doc, v, true);
  doc.end();
  return done;
}

/** Desenha o plano e devolve o y final (fim do conteúdo). */
function layoutPlan(doc: PDFKit.PDFDocument, v: PlanPdfInput, continuous: boolean): number {
  const pro = v.professional ?? {};
  const W = doc.page.width, H = doc.page.height;
  const right = W - M, width = right - M;
  const bottom = H - FOOTER_SPACE;
  const pageRoom = bottom - M; // altura útil de uma página sem cabeçalho
  const proLine1 = join([pro.fullName, crnText(pro.crn)]);
  // Jorge (11/12): "Plano alimentar de" e, embaixo, o nome; o @ fica na linha de baixo do telefone
  let y = drawHeader(doc, { title: "Plano alimentar de", subtitle: v.patientName, lines: [proLine1, pro.phone ?? "", instagramHandle(pro.instagram), pro.email ?? ""] }) + 24;
  const newPage = () => { doc.addPage(); y = M; };

  // Colunas dos alimentos: descrição (esquerda) e quantidade (direita)
  const bulletX = M + 12, textX = M + 22, qtyW = 150, qtyX = right - qtyW;
  const fullTextW = right - textX, textW = qtyX - 12 - textX;
  const itemH = (t: { text: string; quantity: string | null }) => {
    doc.font(R).fontSize(10);
    const a = doc.heightOfString(t.text, { width: t.quantity ? textW : fullTextW });
    doc.font(B);
    const b = t.quantity ? doc.heightOfString(t.quantity, { width: qtyW }) : 0;
    return Math.max(a, b) + 6;
  };
  // Jorge (14/12): sem a palavra "Observação" no PDF; fica só o texto com o filete verde
  const noteText = (label: string, s?: string | null) => (s?.trim() ? { label, text: s.trim() } : null);
  const noteH = (n: { label: string; text: string }) => { doc.font(R).fontSize(9); return doc.heightOfString(n.text, { width: width - 32 }) + 8; };
  const optionLabelH = 20;
  const headH = 32; // pílula do horário + filete
  const contH = 26; // "Almoço (continuação)"

  type Opt = MealSlot["options"][number];
  const optHeight = (s: MealSlot, o: Opt, idx: number) => {
    let h = s.options.length > 1 ? optionLabelH + (idx > 0 ? 6 : 0) : 0;
    for (const i of o.items) h += itemH(itemText(i));
    const n = noteText("Obs.", o.notes);
    if (n) h += noteH(n);
    return h;
  };
  const mealHeight = (s: MealSlot) => {
    let h = headH;
    s.options.forEach((o, idx) => (h += optHeight(s, o, idx)));
    if (!s.options.length) h += 18;
    const sn = noteText("Observação", s.notes);
    if (sn) h += noteH(sn);
    return h + 16;
  };

  let cont: MealSlot | null = null; // refeição em andamento (para o título de continuação)
  const ensure = (h: number) => {
    if (y + h <= bottom) return;
    newPage();
    if (cont) {
      doc.font(B).fontSize(10.5).fillColor(MUTED).text(slotHeading(cont, "  "), M, y, { continued: true, lineBreak: false }).font(R).fillColor(SOFT).text("  (continuação)", { lineBreak: false });
      y += 16;
      doc.moveTo(M, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
      y += contH - 16;
    }
  };

  function drawMealHead(s: MealSlot) {
    doc.font(B).fontSize(10);
    // Sem horário: sem a pílula, o nome começa na margem
    const pillW = s.time ? doc.widthOfString(s.time) + 18 : -10;
    if (s.time) {
      doc.roundedRect(M, y, pillW, 19, 9.5).fill(COLOR.navy);
      doc.fillColor("#ffffff").text(s.time, M, y + 5, { width: pillW, align: "center", lineBreak: false });
    }
    const kcal = v.document.showNutrientsToPatient && s.options.length ? `${fmt(computeSlot(s).energy_kcal.value)} kcal` : "";
    doc.font(B).fontSize(12.5).fillColor(INK).text(s.label, M + pillW + 10, y + 3, { width: width - pillW - (kcal ? 100 : 10), lineBreak: false, ellipsis: true, height: 16 });
    if (kcal) doc.font(R).fontSize(8.5).fillColor(SOFT).text(kcal, right - 90, y + 6, { width: 90, align: "right", lineBreak: false });
    y += 25;
    doc.moveTo(M, y).lineTo(right, y).lineWidth(0.7).strokeColor(LINE).stroke();
    y += headH - 25;
  }

  function drawOption(s: MealSlot, o: Opt, idx: number) {
    if (s.options.length > 1) {
      const first = o.items[0] ? itemH(itemText(o.items[0])) : 0;
      ensure(optionLabelH + (idx > 0 ? 6 : 0) + first); // o rótulo nunca fica sozinho no fim da página
      if (idx > 0) y += 6;
      doc.font(B).fontSize(8.5).fillColor(COLOR.greenDark).text(idx === 0 ? "OPÇÃO 1" : `OU OPÇÃO ${idx + 1}  (SUBSTITUIÇÃO)`, M, y + 3, { characterSpacing: 0.5, lineBreak: false });
      y += optionLabelH;
    }
    for (const i of o.items) {
      const t = itemText(i);
      const ih = itemH(t);
      ensure(ih);
      doc.circle(bulletX, y + 5.5, 1.9).fill(COLOR.green);
      doc.font(R).fontSize(10).fillColor(INK).text(t.text, textX, y, { width: t.quantity ? textW : fullTextW });
      if (t.quantity) doc.font(B).fontSize(10).fillColor(MUTED).text(t.quantity, qtyX, y, { width: qtyW, align: "right" });
      y += ih;
    }
    const n = noteText("Obs.", o.notes);
    if (n) drawNote(n);
  }

  function drawMeal(s: MealSlot) {
    const h = mealHeight(s);
    const room = bottom - y;
    if (h > room) {
      // Cabe a primeira opção aqui e sobra espaço útil? Então quebra entre as opções; senão, a refeição vai inteira para a próxima página.
      const firstH = headH + (s.options[0] ? optHeight(s, s.options[0], 0) : 18) + (s.options.length <= 1 && s.notes?.trim() ? 40 : 0);
      const splitHere = firstH <= room || (h > pageRoom && room > 160);
      if (!splitHere) newPage();
    }
    drawMealHead(s);
    cont = s;
    if (!s.options.length) { doc.font(R).fontSize(10).fillColor(SOFT).text("Livre / a combinar", textX, y); y += 18; }
    const sn = noteText("Observação", s.notes);
    const slotNoteH = sn ? noteH(sn) : 0;
    s.options.forEach((o, idx) => {
      // a observação da refeição acompanha a última opção (nunca fica sozinha na página seguinte)
      const oh = optHeight(s, o, idx) + (idx === s.options.length - 1 ? slotNoteH : 0);
      if (idx > 0 && y + oh > bottom && oh <= pageRoom - contH) ensure(oh); // opção inteira na próxima página
      drawOption(s, o, idx);
    });
    if (sn) drawNote(sn); // Jorge (11/12): Observação mais perto da refeição
    cont = null;
    y += 16;
  }
  function drawNote(n: { label: string; text: string }) {
    const nh = noteH(n);
    ensure(nh);
    // Jorge (11/12): sem o fundo cinza; fica só o filete verde
    doc.rect(M + 8, y + 1, 2.5, nh - 4).fill(COLOR.green);
    doc.font(R).fontSize(9).fillColor(MUTED).text(n.text, M + 20, y + 3, { width: width - 32 });
    y += nh;
  }

  v.document.days.forEach((d, di) => {
    const multi = v.document.days.length > 1;
    const named = multi || d.name.trim();
    const t = v.totalsByDay[d.id];
    const showTotals = v.document.showNutrientsToPatient && t;
    if (di > 0) { if (continuous) y += 18; else newPage(); } // salvo: cada cardápio começa numa página nova
    if (named || showTotals) {
      const ph = showTotals && named ? 46 : 32;
      doc.roundedRect(M, y, width, ph, 8).fill(COLOR.panel);
      doc.rect(M, y, 4, ph).fill(COLOR.green);
      let ty = y + 9;
      if (named) {
        doc.font(B).fontSize(14).fillColor(COLOR.navy).text(d.name.trim() || `Cardápio ${di + 1}`, M + 16, ty, { width: width - 140, lineBreak: false, ellipsis: true, height: 18 });
        if (multi) doc.font(R).fontSize(8.5).fillColor(SOFT).text(`cardápio ${di + 1} de ${v.document.days.length}`, right - 130, ty + 4, { width: 118, align: "right", lineBreak: false });
        ty += 19;
      }
      if (showTotals) doc.font(R).fontSize(9).fillColor(MUTED).text(`${fmt(t.energy_kcal.value)} kcal   ·   Proteínas ${fmt(t.protein_g.value, 1)} g   ·   Carboidratos ${fmt(t.carbohydrate_g.value, 1)} g   ·   Lipídios ${fmt(t.lipids_g.value, 1)} g`, M + 16, ty, { width: width - 28, lineBreak: false, ellipsis: true, height: 12 });
      y += ph + 18;
    }
    // Jorge (14/12): no PDF salvo, as refeições com horário começam sempre numa folha nova, separadas das sem horário
    let prevTimed: boolean | null = null;
    for (const s of sortSlots(d.slots)) {
      const timed = !!s.time?.trim();
      if (!continuous && prevTimed === false && timed) newPage();
      prevTimed = timed;
      drawMeal(s);
    }
  });

  const guidance = (v.document.guidance ?? "").split(/\r?\n/).map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
  if (guidance.length) {
    doc.font(R).fontSize(10);
    const hs = guidance.map((g) => doc.heightOfString(g, { width: fullTextW, lineGap: 1.5 }) + 5);
    const total = 34 + hs.reduce((a, b) => a + b, 0);
    if (y + Math.min(total, 34 + hs[0] + (hs[1] ?? 0)) > bottom || (total <= pageRoom && y + total > bottom && bottom - y < 200)) newPage();
    else y += 4;
    y = sectionTitle(doc, "Orientações gerais", M, y, width);
    guidance.forEach((g, i) => {
      ensure(hs[i]);
      doc.circle(bulletX, y + 5.5, 1.9).fill(COLOR.green);
      doc.font(R).fontSize(10).fillColor(INK).text(g, textX, y, { width: fullTextW, lineGap: 1.5 });
      y += hs[i];
    });
  }

  const end = y;
  drawFooters(doc, v.footer ?? join([proLine1, `emitido em ${emittedToday()}`]));
  return end;
}
