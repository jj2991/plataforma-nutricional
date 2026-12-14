/**
 * Peças comuns a todos os PDFs (plano alimentar, avaliações, recibo e financeiro):
 * cabeçalho azul-marinho com o logo, filete verde, títulos de seção e rodapé com página.
 * Mudou aqui, muda em todos os documentos.
 */
import PDFDocument from "pdfkit";
import path from "node:path";
import { existsSync } from "node:fs";
import { BRAND } from "./brand";

export const M = 42; // margem lateral
export const FONT = { R: "Helvetica", B: "Helvetica-Bold" } as const;
export const COLOR = {
  ink: "#1f2235", muted: "#5b6075", soft: "#8a8fa3", line: "#e3e5ee", tint: "#f3f7f3", zebra: "#f6f7fa", panel: "#eef0f6",
  good: BRAND.colors.greenDark, bad: "#B42318", navy: BRAND.colors.navy, green: BRAND.colors.green, greenDark: BRAND.colors.greenDark,
};
/** Espaço reservado ao rodapé no fim de cada página. */
export const FOOTER_SPACE = 56;

export function newPdf(opts: { title: string; author?: string; layout?: "portrait" | "landscape"; size?: string | [number, number] }) {
  const info: PDFKit.DocumentInfo = { Title: opts.title };
  if (opts.author?.trim()) info.Author = opts.author.trim();
  const doc = new PDFDocument({ size: opts.size ?? "A4", layout: opts.layout ?? "portrait", margin: M, bufferPages: true, info });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
  return { doc, done };
}

export const join = (xs: (string | undefined | null)[], sep = "  ·  ") => xs.map((x) => (x ?? "").trim()).filter(Boolean).join(sep);
/** "CRN-3 12345" fica como está; "12345" vira "CRN 12345". */
export const crnText = (crn?: string | null) => { const c = (crn ?? "").trim(); return c ? (/crn/i.test(c) ? c : `CRN ${c}`) : ""; };
/** Valor do CRN para usar depois de um rótulo "CRN:" sem repetir "CRN": "CRN-3 12345" → "12345 (3ª Região)". */
export const crnValue = (crn?: string | null) => {
  const c = (crn ?? "").trim();
  const reg = c.match(/^crn\s*-?\s*(\d{1,2})\s*[/\s:-]\s*(\S.*)$/i);
  if (reg) return `${reg[2].trim()} (${Number(reg[1])}ª Região)`;
  return c.replace(/^crn\s*[:\-]?\s*(?=\d)/i, "").trim();
};
export const instagramHandle = (v?: string | null) => {
  const h = (v ?? "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@+/, "");
  return h ? `@${h}` : "";
};

export interface HeaderOpts {
  title: string;
  /** Linha logo abaixo do título (paciente, período…) */
  subtitle?: string;
  /** Linhas pequenas de informação. Texto simples ou par [rótulo, valor] ("Nome: …"); vazias ficam de fora. */
  lines?: (string | [string, string])[];
}

/** Faixa azul-marinho com o logo à esquerda e o texto alinhado à direita dele. Devolve o y logo abaixo do filete verde. */
export function drawHeader(doc: PDFKit.PDFDocument, o: HeaderOpts): number {
  const W = doc.page.width, right = W - M;
  const tx = 150, tw = right - tx;
  const lines = (o.lines ?? []).filter((l) => (Array.isArray(l) ? l[1]?.trim() : l?.trim()));
  // altura: título 24 + subtítulo 18 + 8 de respiro + 13 por linha, com folga em cima e embaixo
  const textH = 24 + (o.subtitle ? 19 : 0) + (lines.length ? 8 + lines.length * 13 : 0);
  const h = Math.max(104, textH + 44);
  doc.rect(0, 0, W, h).fill(COLOR.navy);
  const logo = path.join(process.cwd(), "public", BRAND.logo.green);
  const logoH = 54;
  if (existsSync(logo)) doc.image(logo, M, (h - logoH) / 2, { height: logoH });
  let y = (h - textH) / 2 - 1;
  doc.font(FONT.B).fillColor("#ffffff").fontSize(20).text(o.title, tx, y, { width: tw, lineBreak: false, ellipsis: true, height: 24 });
  y += 24;
  if (o.subtitle) { doc.font(FONT.R).fillColor("#ffffff").fontSize(12.5).text(o.subtitle, tx, y + 1, { width: tw, lineBreak: false, ellipsis: true, height: 16 }); y += 19; }
  if (lines.length) y += 8;
  lines.forEach((l, i) => {
    if (Array.isArray(l)) {
      doc.font(FONT.B).fillColor("#cfe8d2").fontSize(9).text(`${l[0]}: `, tx, y, { continued: true, lineBreak: false })
        .font(FONT.R).fillColor("#e4e6f2").text(l[1], { width: tw - doc.widthOfString(`${l[0]}: `), lineBreak: false, ellipsis: true, height: 11 });
    } else {
      doc.font(i === 0 ? FONT.B : FONT.R).fillColor(i === 0 ? "#cfe8d2" : "#e4e6f2").fontSize(9).text(l, tx, y, { width: tw, lineBreak: false, ellipsis: true, height: 11 });
    }
    y += 13;
  });
  doc.rect(0, h, W, 4).fill(COLOR.green);
  doc.font(FONT.R).fillColor(COLOR.ink);
  return h + 4;
}

/** Título de seção: verde-escuro, negrito, com um filete curto embaixo. Devolve o novo y. */
export function sectionTitle(doc: PDFKit.PDFDocument, text: string, x: number, y: number, width: number, note?: string): number {
  doc.font(FONT.B).fontSize(13).fillColor(COLOR.greenDark).text(text, x, y, { width, lineBreak: false });
  if (note) {
    const tw = doc.widthOfString(text);
    doc.font(FONT.R).fontSize(9).fillColor(COLOR.soft).text(note, x + tw + 10, y + 3.5, { width: width - tw - 10, lineBreak: false, ellipsis: true, height: 11 });
  }
  doc.rect(x, y + 19, 28, 2).fill(COLOR.green);
  doc.font(FONT.R).fillColor(COLOR.ink);
  return y + 30;
}

/** Rodapé em todas as páginas: filete, texto à esquerda e "página X de Y" à direita. Chame antes de doc.end(). */
export function drawFooters(doc: PDFKit.PDFDocument, left: string) {
  const range = doc.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p);
    const W = doc.page.width, H = doc.page.height, right = W - M, width = right - M;
    doc.page.margins.bottom = 0; // o rodapé fica abaixo da margem: sem isso o pdfkit criaria outra página
    doc.moveTo(M, H - 40).lineTo(right, H - 40).lineWidth(0.5).strokeColor(COLOR.line).stroke();
    doc.font(FONT.R).fontSize(7.5).fillColor(COLOR.soft).text(left, M, H - 31, { width: width - 90, lineBreak: false, ellipsis: true, height: 10 });
    doc.text(`página ${p - range.start + 1} de ${range.count}`, right - 90, H - 31, { width: 90, align: "right", lineBreak: false, height: 10 });
  }
}

export const emittedToday = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
