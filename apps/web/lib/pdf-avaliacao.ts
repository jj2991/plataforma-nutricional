/**
 * PDF da comparação de avaliações físicas: gráficos da evolução + quadro com números e diferença.
 * Mesmo visual do PDF do plano (faixa azul-marinho com o logo, detalhe verde).
 */
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { fmt } from "@porcao/core";
import { BRAND } from "./brand";
import { shortDate, type Comparison } from "./assessment-compare";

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
  const chunks: Buffer[] = [];
  doc.on("data", (x) => chunks.push(x));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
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

  // Gráficos (só com duas avaliações ou mais e a medida em pelo menos duas)
  const charts = CHARTS.map((m) => ({ m, pts: c.points.map((p) => ({ date: p.date, v: p[m.key] as number | null })).filter((p) => typeof p.v === "number") as { date: string; v: number }[] })).filter((x) => x.pts.length >= 2);
  if (charts.length) {
    doc.fillColor(BRAND.colors.greenDark).fontSize(12).text("Evolução", M, y); y += 18;
    const cols = landscape ? 4 : 3, gap = 10, cw = (inner - gap * (cols - 1)) / cols, ch = 104;
    charts.forEach((x, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      chart(doc, x.m, x.pts, M + col * (cw + gap), y + row * (ch + gap), cw, ch);
    });
    y += Math.ceil(charts.length / cols) * (ch + gap) + 8;
  }

  // Quadro numérico
  const n = c.dates.length, showDelta = n > 1;
  const labelW = landscape ? 150 : 130;
  const colW = (inner - labelW) / (n + (showDelta ? 1 : 0));
  const rowH = 14;
  const header = () => {
    doc.rect(M, y, inner, 18).fill("#EEF0F6");
    doc.fillColor(INK).fontSize(8.5).font("Helvetica-Bold").text("Medida", M + 4, y + 5, { width: labelW - 8 });
    c.dates.forEach((d, i) => doc.text(shortDate(d), M + labelW + i * colW, y + 5, { width: colW - 4, align: "right" }));
    if (showDelta) doc.text("Diferença", M + labelW + n * colW, y + 5, { width: colW - 4, align: "right" });
    y += 18;
    doc.font("Helvetica").fontSize(7).fillColor(MUTED).text("Método", M + 4, y + 3, { width: labelW - 8 });
    c.methods.forEach((m, i) => doc.fillColor(c.methodChanged[i] ? "#B45309" : MUTED).text(`${m}${c.methodChanged[i] ? " *" : ""}`, M + labelW + i * colW, y + 3, { width: colW - 4, align: "right", height: 10, ellipsis: true }));
    y += rowH;
  };
  const ensure = (h: number) => { if (y + h > H - 50) { doc.addPage(); y = M; header(); } };
  doc.fillColor(BRAND.colors.greenDark).fontSize(12).text("Medidas", M, y); y += 18;
  header();
  for (const g of c.groups) {
    ensure(rowH * 2);
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MUTED).text(g.title.toUpperCase(), M + 4, y + 6, { width: inner - 8 });
    doc.font("Helvetica"); y += rowH + 2;
    g.rows.forEach((r, k) => {
      ensure(rowH);
      if (k % 2 === 0) doc.rect(M, y, inner, rowH).fill("#F7F8FB");
      doc.fillColor(INK).fontSize(8.5).text(r.label, M + 4, y + 3, { width: labelW - 8, height: rowH, ellipsis: true });
      r.values.forEach((val, i) => doc.fillColor(INK).text(val === null ? "—" : fmt(val, r.dec), M + labelW + i * colW, y + 3, { width: colW - 4, align: "right" }));
      if (showDelta) doc.font("Helvetica-Bold").fillColor(r.good === null ? MUTED : r.good ? GOOD : BAD).text(r.delta === null ? "—" : `${r.delta > 0 ? "+" : ""}${fmt(r.delta, r.dec)}`, M + labelW + n * colW, y + 3, { width: colW - 4, align: "right" }).font("Helvetica");
      y += rowH;
    });
  }
  y += 8; ensure(30);
  const notes = [
    showDelta ? "Diferença entre a primeira e a última avaliação com a medida. Verde: melhora; vermelho: piora (peso, gordura e medidas descendo; massa magra subindo)." : "",
    c.methodChanged.some(Boolean) ? "* Método de composição diferente da avaliação anterior: compare os percentuais com cautela." : "",
    "— = medida não registrada nesta avaliação.",
  ].filter(Boolean).join("\n");
  doc.fillColor(MUTED).fontSize(7.5).text(notes, M, y, { width: inner });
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
  doc.fillColor(MUTED).fontSize(7.5).text(m.label, x0 + 8, y0 + 7, { width: w / 2 });
  doc.font("Helvetica-Bold").fillColor(good === null ? MUTED : good ? GOOD : BAD).text(`${delta > 0 ? "+" : ""}${fmt(delta, 1)} ${m.unit}`, x0 + w / 2, y0 + 7, { width: w / 2 - 8, align: "right" });
  doc.fillColor(BRAND.colors.navy).fontSize(11).text(`${fmt(last, 1)} ${m.unit}`, x0 + 8, y0 + 18).font("Helvetica");
  const L = x0 + 14, R = x0 + w - 14, T = y0 + 44, B = y0 + h - 16;
  const min = Math.min(...vals), max = Math.max(...vals), pad = (max - min) * 0.2 || 1, lo = min - pad, hi = max + pad;
  const px = (i: number) => L + (i * (R - L)) / Math.max(1, pts.length - 1);
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (B - T);
  doc.moveTo(L, B).lineTo(R, B).lineWidth(0.5).strokeColor("#D1D5DB").stroke();
  doc.moveTo(px(0), py(vals[0]));
  vals.forEach((v, i) => { if (i) doc.lineTo(px(i), py(v)); });
  doc.lineWidth(1.6).strokeColor(m.color).stroke();
  const labelEvery = Math.ceil(pts.length / 6);
  vals.forEach((v, i) => {
    doc.circle(px(i), py(v), 2.4).lineWidth(1.2).fillAndStroke("#ffffff", m.color);
    const show = i === 0 || i === vals.length - 1 || i % labelEvery === 0;
    if (!show) return;
    const align = i === 0 ? "left" : i === vals.length - 1 ? "right" : "center";
    const bx = align === "left" ? px(i) - 4 : align === "right" ? px(i) - 36 : px(i) - 20;
    doc.fillColor(INK).fontSize(6.5).text(fmt(v, 1), bx, py(v) - 10, { width: 40, align });
    doc.fillColor(MUTED).fontSize(6).text(new Date(pts[i].date + "T12:00").toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }), bx, B + 3, { width: 40, align });
  });
}
