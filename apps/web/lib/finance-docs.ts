/** Documentos do financeiro: recibo em PDF e controle anual/mensal em PDF e Excel. */
import ExcelJS from "exceljs";
import { COLOR, FONT, FOOTER_SPACE, M, crnValue, drawFooters, drawHeader, emittedToday, join, newPdf, sectionTitle } from "./pdf-layout";
import { reaisPorExtenso } from "./extenso";

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const METODOS: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", credito: "Cartão de crédito", debito: "Cartão de débito", transferencia: "Transferência", boleto: "Boleto", outro: "Outro" };
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const dataExtenso = (d: string) => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return `${dd} de ${MESES[m - 1].toLowerCase()} de ${y}`; };

const proLines = (p: ReceiptPro, withAddress: boolean): [string, string][] => [["Nome", p.fullName], ["CRN", crnValue(p.crn)], ["CPF", p.cpf], ...(withAddress ? [["Endereço", p.address] as [string, string]] : [])];

export interface ReceiptPro { fullName: string; crn: string; cpf: string; phone: string; address: string; city: string }
export interface Receipt {
  number: number; description: string; amountCents: number; entryDate: string; method: string | null; sessionsIncluded: number;
  payerName: string | null; payerCpf: string | null; professional: ReceiptPro;
}
const cpfFmt = (c: string) => { const d = c.replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c; };

export async function renderReceiptPdf(r: Receipt): Promise<Buffer> {
  const pro = r.professional;
  const { doc, done } = newPdf({ title: "Recibo", author: pro.fullName });
  const top = drawHeader(doc, { title: "Recibo", lines: proLines(pro, true) });
  const W = doc.page.width - 2 * M;
  const payer = r.payerName ? `${r.payerName}${r.payerCpf ? `, CPF ${cpfFmt(r.payerCpf)}` : ", CPF não informado"}` : "________________________________________";
  const sessoes = r.sessionsIncluded > 1 && !r.description.includes(String(r.sessionsIncluded)) ? ` (${r.sessionsIncluded} consultas)` : "";
  doc.font(FONT.R).fillColor(COLOR.ink).fontSize(12).text(
    `Recebi de ${payer}, a importância de ${brl(r.amountCents)} (${reaisPorExtenso(r.amountCents)}), referente a ${r.description}${sessoes}, em ${dataBR(r.entryDate)}.`,
    M, top + 48, { width: W, align: "justify", lineGap: 5 },
  );
  doc.moveDown(1.2);
  doc.text("Para clareza, firmo o presente recibo.", M, doc.y, { width: W, lineGap: 5 });
  doc.moveDown(2.5);
  doc.text(`${pro.city ? `${pro.city}, ` : ""}${dataExtenso(r.entryDate)}.`, M, doc.y, { width: W, align: "right" });
  // Assinatura: nome e, embaixo, CRN, CPF e endereço
  const y = doc.y + 80;
  const cx = doc.page.width / 2;
  doc.moveTo(cx - 150, y).lineTo(cx + 150, y).lineWidth(0.8).strokeColor("#444").stroke();
  doc.font(FONT.B).fillColor(COLOR.ink).fontSize(11).text(pro.fullName || "Nome do(a) nutricionista", cx - 170, y + 8, { width: 340, align: "center" });
  doc.font(FONT.R);
  for (const line of [crnValue(pro.crn) ? `CRN: ${crnValue(pro.crn)}` : "", pro.cpf ? `CPF: ${pro.cpf}` : "", pro.address ? `Endereço: ${pro.address}` : ""].filter(Boolean))
    doc.fillColor(COLOR.muted).fontSize(9).text(line, cx - 170, doc.y + 2, { width: 340, align: "center" });
  drawFooters(doc, join([pro.fullName, pro.phone, `emitido em ${emittedToday()}`]));
  doc.end();
  return done;
}

export interface ReportEntry { kind: string; entryDate: string; description: string; patientName: string | null; patientCpf?: string | null; method: string | null; paid: boolean; amountCents: number }
export interface ReportTotals { receitasCents: number; recebidoCents: number; aReceberCents: number; despesasCents: number; saldoCents: number }
export interface FinanceReport { year: number; month: number | null; total: ReportTotals; months: ReportTotals[]; entries: ReportEntry[]; professional: ReceiptPro }
const situacao = (e: ReportEntry) => (e.kind === "despesa" ? "Despesa" : e.paid ? "Recebido" : "A receber");

/** Forma de pagamento curta para a tabela do PDF. */
const METODO_CURTO: Record<string, string> = { credito: "Crédito", debito: "Débito", transferencia: "Transferência" };

export async function renderFinancePdf(r: FinanceReport): Promise<Buffer> {
  const periodo = r.month ? `${MESES[r.month - 1]} de ${r.year}` : `Ano de ${r.year}`;
  const { doc, done } = newPdf({ title: `Financeiro — ${periodo}`, author: r.professional.fullName });
  let y = drawHeader(doc, { title: "Financeiro", subtitle: periodo, lines: proLines(r.professional, false) }) + 20;
  const W = doc.page.width - 2 * M, bottom = doc.page.height - FOOTER_SPACE;

  // Totais em cartões
  const cards: [string, number, string][] = [["Receitas", r.total.receitasCents, COLOR.navy], ["Recebido", r.total.recebidoCents, COLOR.greenDark], ["A receber", r.total.aReceberCents, "#B45309"], ["Despesas", r.total.despesasCents, COLOR.bad], ["Saldo", r.total.saldoCents, r.total.saldoCents < 0 ? COLOR.bad : COLOR.navy]];
  const gap = 8, cw = (W - gap * (cards.length - 1)) / cards.length;
  cards.forEach(([l, v, color], i) => {
    const x = M + i * (cw + gap);
    doc.roundedRect(x, y, cw, 46, 7).fill(COLOR.panel);
    doc.rect(x, y + 8, 3, 30).fill(color);
    doc.font(FONT.R).fillColor(COLOR.muted).fontSize(8).text(l, x + 12, y + 9, { width: cw - 18, lineBreak: false });
    doc.font(FONT.B).fillColor(color).fontSize(11.5).text(brl(v), x + 12, y + 23, { width: cw - 18, lineBreak: false, ellipsis: true, height: 14 });
  });
  doc.font(FONT.R);
  y += 46 + 26;

  type Col = { title: string; w: number; align: "left" | "right"; wrap?: boolean };
  type Row = { cells: string[]; bold?: boolean; color?: string };
  const fs = 8, pad = 4, lineH = 10.5;
  const table = (cols: Col[], rows: (Row | { group: string })[]) => {
    const drawHead = () => {
      doc.roundedRect(M, y, W, 18, 3).fill(COLOR.navy);
      let x = M;
      cols.forEach((c) => { doc.font(FONT.B).fillColor("#fff").fontSize(fs).text(c.title, x + pad, y + 5.5, { width: c.w - 2 * pad, align: c.align, lineBreak: false }); x += c.w; });
      y += 18;
    };
    const rowHeight = (row: Row) => {
      doc.font(row.bold ? FONT.B : FONT.R).fontSize(fs);
      return Math.max(...cols.map((c, j) => (c.wrap ? doc.heightOfString(row.cells[j] || "-", { width: c.w - 2 * pad, lineGap: 1 }) : lineH))) + 7;
    };
    drawHead();
    let zebra = 0;
    rows.forEach((row, i) => {
      if ("group" in row) {
        const next = rows[i + 1];
        const need = 20 + (next && !("group" in next) ? rowHeight(next) : 0);
        if (y + need > bottom) { doc.addPage(); y = M; drawHead(); }
        doc.font(FONT.B).fontSize(8.5).fillColor(COLOR.greenDark).text(row.group.toUpperCase(), M + pad, y + 8, { width: W - 2 * pad, characterSpacing: 0.4, lineBreak: false });
        y += 20; zebra = 0;
        doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.5).strokeColor(COLOR.line).stroke();
        return;
      }
      const h = rowHeight(row);
      if (y + h > bottom) { doc.addPage(); y = M; drawHead(); }
      if (zebra++ % 2) doc.rect(M, y, W, h).fill(COLOR.zebra);
      if (row.bold) { doc.rect(M, y, W, h).fill("#e8f1e9"); }
      let x = M;
      cols.forEach((c, j) => {
        doc.font(row.bold ? FONT.B : FONT.R).fontSize(fs).fillColor(j === cols.length - 1 && row.color ? row.color : COLOR.ink)
          .text(row.cells[j], x + pad, y + 4, c.wrap ? { width: c.w - 2 * pad, align: c.align, lineGap: 1 } : { width: c.w - 2 * pad, align: c.align, lineBreak: false, ellipsis: true, height: lineH });
        x += c.w;
      });
      y += h;
    });
    doc.font(FONT.R);
    y += 22;
  };

  if (!r.month) {
    y = sectionTitle(doc, "Mês a mês", M, y, W);
    const mw = (W - 111) / 5;
    const rows: Row[] = r.months.map((m, i) => ({ cells: [MESES[i], brl(m.receitasCents), brl(m.recebidoCents), brl(m.aReceberCents), brl(m.despesasCents), brl(m.saldoCents)], color: m.saldoCents < 0 ? COLOR.bad : undefined }));
    rows.push({ cells: ["Total do ano", brl(r.total.receitasCents), brl(r.total.recebidoCents), brl(r.total.aReceberCents), brl(r.total.despesasCents), brl(r.total.saldoCents)], bold: true });
    table([{ title: "Mês", w: 111, align: "left" }, ...["Receitas", "Recebido", "A receber", "Despesas", "Saldo"].map((t) => ({ title: t, w: mw, align: "right" as const }))], rows);
  }
  const sorted = [...r.entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  if (y + 90 > bottom) { doc.addPage(); y = M; }
  y = sectionTitle(doc, "Lançamentos", M, y, W, `${r.entries.length} no período`);
  if (sorted.length === 0) { doc.fillColor(COLOR.muted).fontSize(9).text("Nenhum lançamento no período.", M, y); }
  else {
    const cols: Col[] = [{ title: "Data", w: 54, align: "left" }, { title: "Descrição", w: 112, align: "left", wrap: true }, { title: "Paciente", w: 96, align: "left", wrap: true }, { title: "CPF", w: 70, align: "left" }, { title: "Forma", w: 58, align: "left", wrap: true }, { title: "Situação", w: 46, align: "left" }, { title: "Valor", w: 0, align: "right" }];
    cols[cols.length - 1].w = W - cols.reduce((s, c) => s + c.w, 0);
    const rows: (Row | { group: string })[] = [];
    let lastMonth = "";
    for (const e of sorted) {
      const mk = e.entryDate.slice(0, 7);
      if (!r.month && mk !== lastMonth) { rows.push({ group: MESES[Number(mk.slice(5, 7)) - 1] }); lastMonth = mk; }
      rows.push({
        cells: [dataBR(e.entryDate), e.description, e.patientName ?? "—", e.patientCpf ? cpfFmt(e.patientCpf) : e.patientName ? "não informado" : "—", e.method ? METODO_CURTO[e.method] ?? METODOS[e.method] ?? e.method : "—", situacao(e), (e.kind === "despesa" ? "-" : "") + brl(e.amountCents)],
        color: e.kind === "despesa" ? COLOR.bad : undefined,
      });
    }
    table(cols, rows);
  }
  drawFooters(doc, join([r.professional.fullName, `Financeiro — ${periodo}`, `emitido em ${emittedToday()}`]));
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
