/** Documentos do financeiro: recibo em PDF e controle anual/mensal em PDF e Excel. */
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import path from "node:path";
import { existsSync } from "node:fs";
import { BRAND } from "./brand";
import { reaisPorExtenso } from "./extenso";

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const METODOS: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", credito: "Cartão de crédito", debito: "Cartão de débito", transferencia: "Transferência", boleto: "Boleto", outro: "Outro" };
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const dataExtenso = (d: string) => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return `${dd} de ${MESES[m - 1].toLowerCase()} de ${y}`; };

function pdf(title: string) {
  const doc = new PDFDocument({ size: "A4", margin: 42, info: { Title: title } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on("end", () => r(Buffer.concat(chunks))));
  return { doc, done };
}
/** Faixa azul com o logo; abaixo do título, as linhas "Nome: …", "CRN: …" (vazias ficam de fora). */
function header(doc: PDFKit.PDFDocument, title: string, lines: [string, string][]) {
  const shown = lines.filter(([, v]) => v);
  const h = Math.max(92, 52 + shown.length * 13 + 12);
  doc.rect(0, 0, doc.page.width, h).fill(BRAND.colors.navy);
  const logo = path.join(process.cwd(), "public", BRAND.logo.green);
  if (existsSync(logo)) doc.image(logo, 42, (h - 52) / 2, { height: 52 });
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text(title, 150, 20, { width: doc.page.width - 192 });
  let y = 46;
  for (const [l, v] of shown) {
    doc.font("Helvetica-Bold").fillColor("#d9dcee").fontSize(9).text(`${l}: `, 150, y, { continued: true }).font("Helvetica").text(v, { width: doc.page.width - 192 });
    y += 13;
  }
  doc.font("Helvetica");
  doc.rect(0, h, doc.page.width, 4).fill(BRAND.colors.green);
  return h + 4;
}
const proLines = (p: ReceiptPro, withAddress: boolean): [string, string][] => [["Nome", p.fullName], ["CRN", p.crn], ["CPF", p.cpf], ...(withAddress ? [["Endereço", p.address] as [string, string]] : [])];

export interface ReceiptPro { fullName: string; crn: string; cpf: string; phone: string; address: string; city: string }
export interface Receipt {
  number: number; description: string; amountCents: number; entryDate: string; method: string | null; sessionsIncluded: number;
  payerName: string | null; payerCpf: string | null; professional: ReceiptPro;
}
const cpfFmt = (c: string) => { const d = c.replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c; };

export async function renderReceiptPdf(r: Receipt): Promise<Buffer> {
  const { doc, done } = pdf("Recibo");
  const pro = r.professional;
  const top = header(doc, "Recibo", proLines(pro, true));
  const W = doc.page.width - 84;
  doc.x = 42; doc.y = top + 36;
  const payer = r.payerName ? `${r.payerName}${r.payerCpf ? `, CPF ${cpfFmt(r.payerCpf)}` : ", CPF não informado"}` : "________________________________________";
  const sessoes = r.sessionsIncluded > 1 && !r.description.includes(String(r.sessionsIncluded)) ? ` (${r.sessionsIncluded} consultas)` : "";
  doc.fillColor("#222").fontSize(12).text(
    `Recebi de ${payer}, a importância de ${brl(r.amountCents)} (${reaisPorExtenso(r.amountCents)}), referente a ${r.description}${sessoes}, em ${dataBR(r.entryDate)}.`,
    { width: W, align: "justify", lineGap: 4 },
  );
  doc.moveDown(1);
  doc.text("Para clareza, firmo o presente recibo.", { width: W });
  doc.moveDown(2);
  doc.text(`${pro.city ? `${pro.city}, ` : ""}${dataExtenso(r.entryDate)}.`, { width: W, align: "right" });
  // Assinatura: nome e, embaixo, CRN, CPF e endereço
  const y = doc.y + 70;
  const cx = doc.page.width / 2;
  doc.moveTo(cx - 150, y).lineTo(cx + 150, y).lineWidth(0.8).strokeColor("#444").stroke();
  doc.fillColor("#222").fontSize(11).text(pro.fullName || "Nome do(a) nutricionista", cx - 170, y + 6, { width: 340, align: "center" });
  for (const line of [pro.crn ? `CRN: ${pro.crn}` : "", pro.cpf ? `CPF: ${pro.cpf}` : "", pro.address ? `Endereço: ${pro.address}` : ""].filter(Boolean))
    doc.fillColor("#555").fontSize(9).text(line, cx - 170, doc.y + 1, { width: 340, align: "center" });
  doc.end();
  return done;
}

export interface ReportEntry { kind: string; entryDate: string; description: string; patientName: string | null; patientCpf?: string | null; method: string | null; paid: boolean; amountCents: number }
export interface ReportTotals { receitasCents: number; recebidoCents: number; aReceberCents: number; despesasCents: number; saldoCents: number }
export interface FinanceReport { year: number; month: number | null; total: ReportTotals; months: ReportTotals[]; entries: ReportEntry[]; professional: ReceiptPro }
const situacao = (e: ReportEntry) => (e.kind === "despesa" ? "Despesa" : e.paid ? "Recebido" : "A receber");

export async function renderFinancePdf(r: FinanceReport): Promise<Buffer> {
  const periodo = r.month ? `${MESES[r.month - 1]} de ${r.year}` : `Ano de ${r.year}`;
  const { doc, done } = pdf(`Financeiro — ${periodo}`);
  const top = header(doc, `Financeiro — ${periodo}`, proLines(r.professional, false));
  doc.x = 42;
  const W = doc.page.width - 84;
  // Totais
  const cards: [string, number][] = [["Receitas", r.total.receitasCents], ["Recebido", r.total.recebidoCents], ["A receber", r.total.aReceberCents], ["Despesas", r.total.despesasCents], ["Saldo", r.total.saldoCents]];
  const cw = W / cards.length;
  cards.forEach(([l, v], i) => {
    const x = 42 + i * cw;
    doc.roundedRect(x + 2, top + 16, cw - 4, 40, 6).fill("#F3F4F8");
    doc.fillColor("#666").fontSize(8).text(l, x + 10, top + 22);
    doc.fillColor(BRAND.colors.navy).fontSize(11).text(brl(v), x + 10, top + 36, { width: cw - 16 });
  });
  doc.y = top + 72;
  type Col = [string, number, "left" | "right"];
  const table = (cols: Col[], rows: string[][], bold?: (i: number) => boolean) => {
    const drawHead = () => {
      let x = 42; const y = doc.y;
      doc.rect(42, y - 3, W, 16).fill(BRAND.colors.navy);
      cols.forEach(([t, w, a]) => { doc.fillColor("#fff").fontSize(8).text(t, x + 4, y, { width: w - 8, align: a }); x += w; });
      doc.y = y + 16;
    };
    drawHead();
    rows.forEach((row, i) => {
      if (doc.y > 780) { doc.addPage(); doc.y = 42; drawHead(); }
      let x = 42; const y = doc.y;
      if (i % 2) doc.rect(42, y - 2, W, 14).fill("#F7F7FA");
      cols.forEach(([, w, a], j) => { doc.fillColor("#222").font(bold?.(i) ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(row[j], x + 4, y, { width: w - 8, height: 10, align: a, lineBreak: false, ellipsis: true }); x += w; });
      doc.font("Helvetica"); doc.y = y + 14;
    });
    doc.moveDown(1);
  };
  if (!r.month) {
    doc.fillColor(BRAND.colors.greenDark).fontSize(12).text("Mês a mês", 42); doc.moveDown(0.3);
    const rows = r.months.map((m, i) => [MESES[i], brl(m.receitasCents), brl(m.recebidoCents), brl(m.aReceberCents), brl(m.despesasCents), brl(m.saldoCents)]);
    rows.push(["Total do ano", brl(r.total.receitasCents), brl(r.total.recebidoCents), brl(r.total.aReceberCents), brl(r.total.despesasCents), brl(r.total.saldoCents)]);
    table([["Mês", 111, "left"], ["Receitas", 80, "right"], ["Recebido", 80, "right"], ["A receber", 80, "right"], ["Despesas", 80, "right"], ["Saldo", 80, "right"]], rows, (i) => i === 12);
  }
  doc.fillColor(BRAND.colors.greenDark).fontSize(12).text(`Lançamentos (${r.entries.length})`, 42); doc.moveDown(0.3);
  if (r.entries.length === 0) doc.fillColor("#666").fontSize(9).text("Nenhum lançamento no período.");
  else table([["Data", 54, "left"], ["Descrição", 106, "left"], ["Paciente", 100, "left"], ["CPF", 68, "left"], ["Forma", 66, "left"], ["Situação", 48, "left"], ["Valor", 69, "right"]],
    [...r.entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate)).map((e) => [dataBR(e.entryDate), e.description, e.patientName ?? "—", e.patientCpf ? cpfFmt(e.patientCpf) : e.patientName ? "não informado" : "—", e.method ? METODOS[e.method] ?? e.method : "—", situacao(e), (e.kind === "despesa" ? "-" : "") + brl(e.amountCents)]));
  doc.end();
  return done;
}

export async function renderFinanceXlsx(r: FinanceReport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma nutricional";
  const money = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
  const headStyle = (row: ExcelJS.Row) => { row.font = { bold: true, color: { argb: "FFFFFFFF" } }; row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B1C38" } }; };
  if (!r.month) {
    const ws = wb.addWorksheet(`Resumo ${r.year}`);
    ws.columns = [{ header: "Mês", key: "m", width: 16 }, { header: "Receitas", key: "rec", width: 14 }, { header: "Recebido", key: "rcb", width: 14 }, { header: "A receber", key: "ar", width: 14 }, { header: "Despesas", key: "d", width: 14 }, { header: "Saldo", key: "s", width: 14 }];
    headStyle(ws.getRow(1));
    r.months.forEach((m, i) => ws.addRow({ m: MESES[i], rec: m.receitasCents / 100, rcb: m.recebidoCents / 100, ar: m.aReceberCents / 100, d: m.despesasCents / 100, s: m.saldoCents / 100 }));
    const tot = ws.addRow({ m: "Total do ano", rec: { formula: "SUM(B2:B13)" }, rcb: { formula: "SUM(C2:C13)" }, ar: { formula: "SUM(D2:D13)" }, d: { formula: "SUM(E2:E13)" }, s: { formula: "SUM(F2:F13)" } });
    tot.font = { bold: true };
    ["B", "C", "D", "E", "F"].forEach((c) => (ws.getColumn(c).numFmt = money));
  }
  const ws = wb.addWorksheet(r.month ? `${MESES[r.month - 1]} ${r.year}` : `Lançamentos ${r.year}`);
  ws.columns = [{ header: "Data", key: "d", width: 12 }, { header: "Tipo", key: "t", width: 10 }, { header: "Descrição", key: "desc", width: 36 }, { header: "Paciente", key: "p", width: 30 }, { header: "CPF", key: "cpf", width: 16 }, { header: "Forma", key: "f", width: 18 }, { header: "Situação", key: "s", width: 12 }, { header: "Valor", key: "v", width: 14 }];
  headStyle(ws.getRow(1));
  for (const e of [...r.entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate))) {
    const [y, m, d] = e.entryDate.slice(0, 10).split("-").map(Number);
    ws.addRow({ d: new Date(Date.UTC(y, m - 1, d)), t: e.kind === "despesa" ? "Despesa" : "Receita", desc: e.description, p: e.patientName ?? "", cpf: e.patientCpf ? cpfFmt(e.patientCpf) : "", f: e.method ? METODOS[e.method] ?? e.method : "", s: situacao(e), v: (e.kind === "despesa" ? -1 : 1) * e.amountCents / 100 });
  }
  ws.getColumn("d").numFmt = "dd/mm/yyyy";
  ws.getColumn("v").numFmt = money;
  const n = ws.rowCount;
  const tot = ws.addRow({ desc: "Saldo do período (recebido − despesas)", v: r.total.saldoCents / 100 });
  tot.font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  if (n > 1) ws.autoFilter = { from: "A1", to: `H${n}` };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
