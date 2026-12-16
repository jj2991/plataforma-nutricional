/**
 * PDF da comparação de avaliações físicas: gráficos da evolução + quadro com números e diferença.
 * Cabeçalho, rodapé e títulos vêm de lib/pdf-layout.ts (iguais em todos os PDFs). Medidas primeiro, gráficos depois.
 */
import { fmt } from "@porcao/core";
import { BRAND } from "./brand";
import { COLOR, FONT, FOOTER_SPACE, M, crnText, drawFooters, drawHeader, emittedToday, join, newPdf, sectionTitle } from "./pdf-layout";
import { axisDate, chartLabels, shortDate, type Comparison } from "./assessment-compare";

// Ordem pedida pelo Jorge (11/12): peso, % gordura, % massa magra, massa gorda, massa magra, cintura, abdômen.
const CHARTS: { key: keyof Comparison["points"][number]; label: string; unit: string; color: string; downGood: boolean }[] = [
  { key: "weightKg", label: "Peso", unit: "kg", color: BRAND.colors.navy, downGood: true },
  { key: "fatPct", label: "% de gordura", unit: "%", color: BRAND.colors.green, downGood: true },
  { key: "leanPct", label: "% de massa magra", unit: "%", color: "#0F766E", downGood: false },
  { key: "fatKg", label: "Massa gorda", unit: "kg", color: "#C2410C", downGood: true },
  { key: "leanKg", label: "Massa magra", unit: "kg", color: "#3B6FD8", downGood: false },
  { key: "waistCm", label: "Cintura", unit: "cm", color: "#B45309", downGood: true },
  { key: "abdomenCm", label: "Abdômen", unit: "cm", color: "#0E7490", downGood: true },
];
const GOOD = BRAND.colors.greenDark, BAD = "#B42318", MUTED = "#6B7280", INK = "#1F2937";

/** Nome curto do método para caber na coluna: "7 dobras: Jackson, Pollock & Ward" → "J&P 7 dobras". */
export function shortMethod(label: string) {
  const m = label.match(/^(\d) dobras: (.+)$/);
  if (m) {
    const who = /jackson/i.test(m[2]) ? "J&P" : m[2].replace(/\s*\(.*\)\s*/, "").split(/[\s&,]+/)[0];
    return `${who} ${m[1]} dobras`;
  }
  if (/^weltman/i.test(label)) return "Weltman";
  if (/^deurenberg/i.test(label)) return "Deurenberg";
  if (/kyle/i.test(label)) return "Kyle (BIA)";
  if (label === "sem composição") return "—";
  return label;
}

export async function renderAssessmentComparisonPdf(v: { patientName: string; c: Comparison; brand?: string; professional?: { fullName?: string; crn?: string; phone?: string; email?: string; instagram?: string } | null }): Promise<Buffer> {
  const { c } = v;
  const pro = v.professional ?? {};
  const { doc, done } = newPdf({ title: `${v.c.dates.length === 1 ? "Avaliação física" : "Comparação de avaliações"} — ${v.patientName}`, author: pro.fullName });
  const W = doc.page.width, H = doc.page.height, inner = W - 2 * M, bottom = H - FOOTER_SPACE;
  const proLine = join([pro.fullName, crnText(pro.crn)]);
  // Jorge (11/12): sem a linha "N avaliações · data a data" no cabeçalho
  let y = drawHeader(doc, { title: v.c.dates.length === 1 ? "Avaliação física" : "Comparação de avaliações físicas", subtitle: v.patientName, lines: [proLine, v.brand ?? ""] }) + 22;

  // Quadro numérico: até 6 datas por bloco (8 quando passa de 12); com mais, os blocos são equilibrados e cada um começa numa página
  // (a coluna Diferença vai no último). Cada bloco cabe inteiro numa página.
  const n = c.dates.length, showDelta = n > 1;
  const maxPer = n > 12 ? 8 : 6; // muitas avaliações: colunas um pouco mais estreitas, menos páginas
  const nChunks = Math.max(1, Math.ceil(n / maxPer));
  const per = Math.ceil(n / nChunks);
  const labelW = 128, rowH = 14.5, groupH = 20, headRowH = 20, methodRowH = 15;
  const chunks: number[][] = [];
  for (let i = 0; i < n; i += per) chunks.push(Array.from({ length: Math.min(per, n - i) }, (_, k) => i + k));
  const colW = (inner - labelW) / (per + (showDelta ? 1 : 0));
  const narrow = colW < 50;
  const colMethod = (m: string) => (narrow ? shortMethod(m).replace(" dobras", "") : shortMethod(m));
  const methodsShort = c.methods.map(colMethod);
  let cols: number[] = []; let withDelta = false;
  const deltaX = () => M + labelW + cols.length * colW;
  const header = () => {
    doc.roundedRect(M, y, inner, headRowH, 4).fill(COLOR.navy);
    doc.font(FONT.B).fontSize(8.5).fillColor("#ffffff").text("Medida", M + 8, y + 6, { width: labelW - 12, lineBreak: false });
    cols.forEach((di, i) => doc.text(shortDate(c.dates[di]), M + labelW + i * colW, y + 6, { width: colW - 8, align: "right", lineBreak: false }));
    if (withDelta) doc.fillColor("#cfe8d2").text("Diferença", deltaX(), y + 6, { width: colW - 8, align: "right", lineBreak: false });
    y += headRowH;
    doc.font(FONT.R).fontSize(7).fillColor(COLOR.muted).text("Método", M + 8, y + 4.5, { width: labelW - 12, lineBreak: false });
    cols.forEach((di, i) => doc.fillColor(c.methodChanged[di] ? "#B45309" : COLOR.muted).text(methodsShort[di], M + labelW + i * colW + 2, y + 4.5, { width: colW - 10, align: "right", lineBreak: false, ellipsis: true, height: 9 }));
    y += methodRowH;
    doc.moveTo(M, y).lineTo(M + inner, y).lineWidth(0.5).strokeColor(COLOR.line).stroke();
  };
  const ensure = (h: number) => { if (y + h > bottom) { doc.addPage(); y = M; header(); } };
  chunks.forEach((chunk, ci) => {
    cols = chunk; withDelta = showDelta && ci === chunks.length - 1;
    if (ci > 0) { doc.addPage(); y = M; }
    const range = chunks.length > 1 ? `avaliações ${chunk[0] + 1} a ${chunk.at(-1)! + 1} de ${n}` : undefined;
    y = sectionTitle(doc, ci > 0 ? "Medidas (continuação)" : "Medidas", M, y, inner, range);
    header();
    for (const g of c.groups) {
      ensure(groupH + rowH);
      doc.font(FONT.B).fontSize(7.5).fillColor(COLOR.greenDark).text(g.title.toUpperCase(), M + 8, y + 9, { width: inner - 16, characterSpacing: 0.4, lineBreak: false });
      y += groupH;
      g.rows.forEach((r, k) => {
        if (r.gapBefore) y += rowH; // linha em branco (RCQ, AMB e AGB abaixo da soma de dobras)
        ensure(rowH);
        if (k % 2 === 0) doc.rect(M, y, inner, rowH).fill(COLOR.zebra);
        if (withDelta) doc.rect(deltaX(), y, colW, rowH).fill(k % 2 === 0 ? "#eaf3eb" : "#f3f8f3");
        doc.font(FONT.R).fontSize(8.5).fillColor(COLOR.ink).text(r.label, M + 8, y + 3.5, { width: labelW - 12, height: rowH, lineBreak: false, ellipsis: true });
        cols.forEach((di, i) => { const val = r.values[di]; doc.fillColor(val === null ? COLOR.soft : COLOR.ink).text(val === null ? "—" : fmt(val, r.dec), M + labelW + i * colW, y + 3.5, { width: colW - 8, align: "right", lineBreak: false }); });
        if (withDelta) doc.font(FONT.B).fillColor(r.good === null ? COLOR.muted : r.good ? GOOD : BAD).text(r.delta === null ? "—" : `${r.delta > 0 ? "+" : ""}${fmt(r.delta, r.dec)}`, deltaX(), y + 3.5, { width: colW - 8, align: "right", lineBreak: false }).font(FONT.R);
        y += rowH;
      });
    }
  });
  // Jorge (11/12): sem a legenda embaixo da tabela (Diferença, métodos, "—")
  y += 28;

  // Gráficos (só com duas avaliações ou mais e a medida em pelo menos duas), 3 por linha
  const charts = CHARTS.map((m) => ({ m, pts: c.points.map((p) => ({ date: p.date, v: p[m.key] as number | null })).filter((p) => typeof p.v === "number") as { date: string; v: number }[] })).filter((x) => x.pts.length >= 2);
  if (charts.length) {
    const perRow = 3, gap = 12, cw = (inner - gap * (perRow - 1)) / perRow, ch = 132;
    // Gráficos sempre em página própria, separados das medidas
    doc.addPage(); y = M;
    y = sectionTitle(doc, "Evolução", M, y, inner, `da primeira (${shortDate(charts[0].pts[0].date)}) à última avaliação`);
    for (let i = 0; i < charts.length; i += perRow) {
      if (y + ch > bottom) { doc.addPage(); y = M; }
      charts.slice(i, i + perRow).forEach((x, k) => chart(doc, x.m, x.pts, M + k * (cw + gap), y, cw, ch));
      y += ch + gap;
    }
  }

  drawFooters(doc, join([proLine, `emitido em ${emittedToday()}`]));
  doc.end();
  return done;
}

function chart(doc: PDFKit.PDFDocument, m: (typeof CHARTS)[number], pts: { date: string; v: number }[], x0: number, y0: number, w: number, h: number) {
  const vals = pts.map((p) => p.v);
  const first = vals[0], last = vals[vals.length - 1], delta = last - first;
  const good = Math.abs(delta) < 1e-9 ? null : (delta < 0) === m.downGood;
  doc.roundedRect(x0, y0, w, h, 8).fill("#F4F5F9");
  doc.fillColor(MUTED).fontSize(8.5).text(m.label, x0 + 9, y0 + 8, { width: w / 2 });
  doc.font("Helvetica-Bold").fillColor(good === null ? MUTED : good ? GOOD : BAD).text(`${delta > 0 ? "+" : ""}${fmt(delta, 1)} ${m.unit}`, x0 + w / 2, y0 + 8, { width: w / 2 - 9, align: "right" });
  doc.fillColor(BRAND.colors.navy).fontSize(12).text(`${fmt(last, 1)} ${m.unit}`, x0 + 9, y0 + 21).font("Helvetica");
  // Jorge (11/12): todas as datas escolhidas aparecem na base. Pontos com espaço igual entre si (não pela distância no
  // tempo) e, se não couberem deitadas, as datas ficam inclinadas.
  const n = pts.length;
  const dupMonth = new Set(pts.map((p) => p.date.slice(0, 7))).size < n;
  const dateText = (d: string) => (dupMonth ? shortDate(d) : axisDate(d));
  const L0 = x0 + 16, R0 = x0 + w - 16;
  const step = n > 1 ? (R0 - L0) / (n - 1) : 0;
  doc.font("Helvetica").fontSize(7);
  const labelW = Math.max(...pts.map((p) => doc.widthOfString(dateText(p.date))));
  const tilt = n > 1 && step < labelW + 6;
  const L = L0 + (tilt ? 4 : 0), R = R0, T = y0 + 52, B = y0 + h - (tilt ? 34 : 18);
  const xs = pts.map((_, i) => (n > 1 ? L + (i * (R - L)) / (n - 1) : (L + R) / 2));
  const min = Math.min(...vals), max = Math.max(...vals), pad = (max - min) * 0.2 || 1, lo = min - pad, hi = max + pad;
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (B - T);
  // Inclinadas, as datas precisam de ~10 pt entre si; só com dezenas de avaliações algumas ficam de fora
  const lbl = chartLabels(xs, vals, 26, tilt ? 10 : 40);
  const values = lbl.values;
  const dates = step >= 10 || !tilt ? new Set(pts.map((_, i) => i)) : lbl.dates;
  doc.moveTo(L - 6, B).lineTo(R + 6, B).lineWidth(0.5).strokeColor("#D1D5DB").stroke();
  doc.moveTo(xs[0], py(vals[0]));
  vals.forEach((v, i) => { if (i) doc.lineTo(xs[i], py(v)); });
  doc.lineWidth(1.6).strokeColor(m.color).stroke();
  // Com muitos pontos, só os pontos com rótulo ganham bolinha (senão a linha vira um cordão)
  const many = vals.length > 24;
  const r = vals.length > 12 ? 1.8 : 2.5;
  vals.forEach((v, i) => {
    if (!many || values.has(i) || i === 0 || i === vals.length - 1) doc.circle(xs[i], py(v), r).lineWidth(1.1).fillAndStroke("#ffffff", m.color);
    const align = xs[i] < L + 14 ? "left" : xs[i] > R - 14 ? "right" : "center";
    const bx = align === "left" ? xs[i] - 6 : align === "right" ? xs[i] - 38 : xs[i] - 22;
    if (values.has(i)) doc.font("Helvetica-Bold").fillColor(INK).fontSize(7.5).text(fmt(v, 1), bx, py(v) - 11, { width: 44, align, lineBreak: false }).font("Helvetica");
    if (!dates.has(i)) return;
    if (!tilt) doc.fillColor(MUTED).fontSize(7).text(dateText(pts[i].date), bx, B + 4, { width: 44, align, lineBreak: false });
    else {
      const t = dateText(pts[i].date), tw = doc.fontSize(7).widthOfString(t);
      doc.save().translate(xs[i] + 2, B + 4).rotate(-50).fillColor(MUTED).text(t, -tw, 0, { width: tw + 2, lineBreak: false }).restore();
    }
  });
}
