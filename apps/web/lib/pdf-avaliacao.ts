/**
 * PDF da comparação de avaliações físicas: gráficos da evolução + quadro com números e diferença.
 * Mesmo visual do PDF do plano (faixa azul-marinho com o logo, detalhe verde).
 */
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { fmt } from "@porcao/core";
import { BRAND } from "./brand";
import { axisDate, chartLabels, shortDate, type Comparison } from "./assessment-compare";

const CHARTS: { key: keyof Comparison["points"][number]; label: string; unit: string; color: string; downGood: boolean }[] = [
  { key: "weightKg", label: "Peso", unit: "kg", color: BRAND.colors.navy, downGood: true },
  { key: "fatPct", label: "% de gordura", unit: "%", color: BRAND.colors.green, downGood: true },
  { key: "leanKg", label: "Massa magra", unit: "kg", color: "#3B6FD8", downGood: false },
  { key: "fatKg", label: "Massa gorda", unit: "kg", color: "#C2410C", downGood: true },
  { key: "skinSum", label: "Soma de dobras", unit: "mm", color: "#7C3AED", downGood: true },
  { key: "waistCm", label: "Cintura", unit: "cm", color: "#B45309", downGood: true },
  { key: "abdomenCm", label: "Abdômen", unit: "cm", color: "#0E7490", downGood: true },
  { key: "bmi", label: "IMC", unit: "kg/m²", color: "#475569", downGood: true },
];
const GOOD = BRAND.colors.greenDark, BAD = "#B42318", MUTED = "#6B7280", INK = "#1F2937";

export async function renderAssessmentComparisonPdf(v: { patientName: string; c: Comparison; brand?: string }): Promise<Buffer> {
  const { c } = v;
  const landscape = c.dates.length > 5;
  const doc = new PDFDocument({ size: "A4", layout: landscape ? "landscape" : "portrait", margin: 36, bufferPages: true, info: { Title: `Comparação de avaliações — ${v.patientName}` } });
  const buf: Buffer[] = [];
  doc.on("data", (x) => buf.push(x));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(buf))));
  const W = doc.page.width, H = doc.page.height, M = 36, inner = W - 2 * M;

  // Cabeçalho
  doc.rect(0, 0, W, 84).fill(BRAND.colors.navy);
  const logo = path.join(process.cwd(), "public", BRAND.logo.green);
  if (existsSync(logo)) doc.image(logo, M, 18, { height: 48 });
  doc.fillColor("#ffffff").fontSize(15).text(`Comparação de avaliações físicas`, 140, 22, { width: W - 176 });
  doc.fillColor("#d9dcee").fontSize(10).text(v.patientName, 140, 42, { width: W - 176 });
  const span = c.dates.length > 1 ? `${c.dates.length} avaliações · ${shortDate(c.dates[0])} a ${shortDate(c.dates.at(-1)!)}` : `Avaliação de ${shortDate(c.dates[0] ?? "")}`;
  doc.fontSize(8).text(`${span}${v.brand ? ` · ${v.brand}` : ""}`, 140, 58, { width: W - 176 });
  doc.rect(0, 84, W, 4).fill(BRAND.colors.green);
  let y = 104;

  // Quadro numérico: com muitas avaliações, quebra em blocos de datas (a diferença vai no último)
  const n = c.dates.length, showDelta = n > 1;
  const per = landscape ? 9 : 5;
  const labelW = landscape ? 150 : 130;
  const rowH = 14;
  const chunks: number[][] = [];
  for (let i = 0; i < n; i += per) chunks.push(Array.from({ length: Math.min(per, n - i) }, (_, k) => i + k));
  const colW = (inner - labelW) / (Math.min(per, n) + (showDelta ? 1 : 0));
  let cols: number[] = []; let withDelta = false;
  const header = () => {
    doc.rect(M, y, inner, 18).fill("#EEF0F6");
    doc.fillColor(INK).fontSize(8.5).font("Helvetica-Bold").text("Medida", M + 4, y + 5, { width: labelW - 8 });
    cols.forEach((di, i) => doc.text(shortDate(c.dates[di]), M + labelW + i * colW, y + 5, { width: colW - 4, align: "right" }));
    if (withDelta) doc.text("Diferença", M + labelW + cols.length * colW, y + 5, { width: colW - 4, align: "right" });
    y += 18;
    doc.font("Helvetica").fontSize(7).fillColor(MUTED).text("Método", M + 4, y + 3, { width: labelW - 8 });
    cols.forEach((di, i) => doc.fillColor(c.methodChanged[di] ? "#B45309" : MUTED).text(`${c.methods[di]}${c.methodChanged[di] ? " *" : ""}`, M + labelW + i * colW, y + 3, { width: colW - 4, align: "right", height: 10, ellipsis: true }));
    y += rowH;
  };
  const ensure = (h: number) => { if (y + h > H - 50) { doc.addPage(); y = M; if (cols.length) header(); } };
  if (y + 80 > H - 50) { doc.addPage(); y = M; }
  doc.fillColor(BRAND.colors.greenDark).fontSize(12).text("Medidas", M, y); y += 18;
  chunks.forEach((chunk, ci) => {
    cols = chunk; withDelta = showDelta && ci === chunks.length - 1;
    if (ci > 0) { y += 10; ensure(60); }
    header();
    for (const g of c.groups) {
      ensure(rowH * 2);
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MUTED).text(g.title.toUpperCase(), M + 4, y + 6, { width: inner - 8 });
      doc.font("Helvetica"); y += rowH + 2;
      g.rows.forEach((r, k) => {
        ensure(rowH);
        if (k % 2 === 0) doc.rect(M, y, inner, rowH).fill("#F7F8FB");
        doc.fillColor(INK).fontSize(8.5).text(r.label, M + 4, y + 3, { width: labelW - 8, height: rowH, ellipsis: true });
        cols.forEach((di, i) => { const val = r.values[di]; doc.fillColor(INK).text(val === null ? "—" : fmt(val, r.dec), M + labelW + i * colW, y + 3, { width: colW - 4, align: "right" }); });
        if (withDelta) doc.font("Helvetica-Bold").fillColor(r.good === null ? MUTED : r.good ? GOOD : BAD).text(r.delta === null ? "—" : `${r.delta > 0 ? "+" : ""}${fmt(r.delta, r.dec)}`, M + labelW + cols.length * colW, y + 3, { width: colW - 4, align: "right" }).font("Helvetica");
        y += rowH;
      });
    }
  });
  y += 8; ensure(30);
  const notes = [
    showDelta ? "Diferença entre as duas últimas avaliações com a medida. Verde: melhora; vermelho: piora (peso, gordura e medidas descendo; massa magra subindo)." : "",
    c.methodChanged.some(Boolean) ? "* Método de composição diferente da avaliação anterior: compare os percentuais com cautela." : "",
    "— = medida não registrada nesta avaliação.",
  ].filter(Boolean).join("\n");
  doc.fillColor(MUTED).fontSize(7.5).text(notes, M, y, { width: inner });
  y = doc.y + 14;

  // Gráficos (só com duas avaliações ou mais e a medida em pelo menos duas), 3 por linha
  const charts = CHARTS.map((m) => ({ m, pts: c.points.map((p) => ({ date: p.date, v: p[m.key] as number | null })).filter((p) => typeof p.v === "number") as { date: string; v: number }[] })).filter((x) => x.pts.length >= 2);
  if (charts.length) {
    if (y + 150 > H - 46) { doc.addPage(); y = M; }
    doc.fillColor(BRAND.colors.greenDark).fontSize(12).text("Evolução", M, y); y += 18;
    const cols = 3, gap = 12, cw = (inner - gap * (cols - 1)) / cols, ch = landscape ? 140 : 128;
    for (let i = 0; i < charts.length; i += cols) {
      if (y + ch > H - 46) { doc.addPage(); y = M; }
      charts.slice(i, i + cols).forEach((x, k) => chart(doc, x.m, x.pts, M + k * (cw + gap), y, cw, ch));
      y += ch + gap;
    }
  }

  // Rodapé em todas as páginas
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fontSize(7).fillColor("#9CA3AF").text(`Gerado em ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · página ${i + 1} de ${range.count}`, M, H - 30, { width: inner, align: "center", lineBreak: false });
  }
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
  const L = x0 + 16, R = x0 + w - 16, T = y0 + 52, B = y0 + h - 18;
  const min = Math.min(...vals), max = Math.max(...vals), pad = (max - min) * 0.2 || 1, lo = min - pad, hi = max + pad;
  const t = pts.map((p) => new Date(p.date + "T12:00").getTime()), span = t[t.length - 1] - t[0];
  const xs = t.map((ti, i) => L + (span ? (ti - t[0]) / span : i / Math.max(1, t.length - 1)) * (R - L));
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (B - T);
  const { values, dates } = chartLabels(xs, vals, 26, 40);
  doc.moveTo(L - 6, B).lineTo(R + 6, B).lineWidth(0.5).strokeColor("#D1D5DB").stroke();
  doc.moveTo(xs[0], py(vals[0]));
  vals.forEach((v, i) => { if (i) doc.lineTo(xs[i], py(v)); });
  doc.lineWidth(1.6).strokeColor(m.color).stroke();
  const r = vals.length > 12 ? 1.8 : 2.5;
  vals.forEach((v, i) => {
    doc.circle(xs[i], py(v), r).lineWidth(1.1).fillAndStroke("#ffffff", m.color);
    const align = xs[i] < L + 14 ? "left" : xs[i] > R - 14 ? "right" : "center";
    const bx = align === "left" ? xs[i] - 6 : align === "right" ? xs[i] - 38 : xs[i] - 22;
    if (values.has(i)) doc.font("Helvetica-Bold").fillColor(INK).fontSize(7.5).text(fmt(v, 1), bx, py(v) - 11, { width: 44, align, lineBreak: false }).font("Helvetica");
    if (dates.has(i)) doc.fillColor(MUTED).fontSize(7).text(axisDate(pts[i].date), bx, B + 4, { width: 44, align, lineBreak: false });
  });
}
