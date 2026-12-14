/**
 * Gera PDFs de exemplo com dados FICTÍCIOS para conferir a diagramação.
 * Uso (na pasta apps/web): npx tsx scripts/pdf-amostras.ts /tmp/pdfs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { computeDay, type MealItem, type MealSlot, type PlanDocument } from "@porcao/core";
import { renderPlanPdf } from "../lib/pdf";
import { renderAssessmentComparisonPdf } from "../lib/pdf-avaliacao";
import { compareAssessments, type AssessmentLike } from "../lib/assessment-compare";
import { renderFinancePdf, renderReceiptPdf, type ReportEntry, type ReportTotals } from "../lib/finance-docs";

const out = process.argv[2] ?? "/tmp/pdfs";
mkdirSync(out, { recursive: true });
let seq = 0; const id = () => `x${++seq}`;

const food = (name: string, kcal: number, p: number, c: number, l: number) => ({
  foodId: id(), name, source: "TACO" as never, basisGrams: 100,
  nutrients: { energy_kcal: kcal, protein_g: p, carbohydrate_g: c, lipids_g: l } as never,
});
const it = (name: string, g: number, kcal: number, p: number, c: number, l: number, note?: string, measure?: string): MealItem => ({
  id: id(), food: food(name, kcal, p, c, l), quantity: measure ? 1 : g, unit: measure ? "medida" : "g",
  measure: measure ? { label: measure, grams: g } : null, note: note ?? null,
});
const slot = (time: string, label: string, opts: { items: MealItem[]; notes?: string }[], notes?: string): MealSlot => {
  const options = opts.map((o, i) => ({ id: id(), name: `Opção ${i + 1}`, items: o.items, notes: o.notes ?? null }));
  return { id: id(), label, category: "outro", time, options, referenceOptionId: options[0]?.id ?? null, notes: notes ?? null };
};

const dayTreino = [
  slot("06:30", "Café da manhã", [
    { items: [it("Pão francês", 50, 300, 8, 58, 3, "1 pão francês OU 2 fatias de pão de forma integral"), it("Ovo de galinha inteiro, cozido", 100, 146, 13, 1, 10, undefined, "2 unidades médias"), it("Queijo minas frescal", 30, 264, 17, 3, 20), it("Mamão papaia", 150, 40, 0.5, 10, 0.1), it("Café sem açúcar", 150, 2, 0, 0, 0)] },
    { items: [it("Tapioca (goma)", 60, 240, 0, 60, 0), it("Frango desfiado", 60, 160, 32, 0, 3), it("Banana prata", 90, 98, 1.3, 26, 0.1)] },
  ], "Pode trocar o café por chá verde. Evite adoçar."),
  slot("09:30", "Lanche da manhã", [{ items: [it("Iogurte natural desnatado", 170, 41, 4, 6, 0.3), it("Aveia em flocos", 20, 394, 14, 67, 8), it("Morango", 100, 30, 1, 7, 0.3)] }]),
  slot("12:30", "Almoço", [
    { items: [it("Arroz integral cozido", 120, 124, 2.6, 26, 1, "4 colheres de sopa de arroz integral OU 2 batatas médias cozidas"), it("Feijão carioca cozido", 100, 76, 4.8, 13.6, 0.5, "1 concha média de feijão (pode ser preto ou carioca)"), it("Peito de frango grelhado", 150, 159, 32, 0, 2.5), it("Salada de folhas verdes à vontade com tomate, pepino e cenoura ralada, temperada com 1 colher de chá de azeite extra virgem e limão", 150, 20, 1, 4, 0.2), it("Azeite de oliva extra virgem", 5, 884, 0, 0, 100)] },
    { items: [it("Macarrão integral cozido", 140, 124, 5, 26, 1), it("Patinho moído refogado", 130, 219, 35, 0, 7), it("Legumes no vapor (abobrinha, brócolis e cenoura)", 150, 25, 2, 5, 0.3)], notes: "Na substituição, o molho de tomate deve ser caseiro e sem açúcar." },
  ], "Mastigue devagar e beba água só depois da refeição."),
  slot("15:30", "Lanche da tarde", [{ items: [it("Whey protein isolado", 30, 380, 85, 5, 2, undefined, "1 scoop"), it("Banana prata", 90, 98, 1.3, 26, 0.1), it("Pasta de amendoim integral", 15, 590, 25, 20, 50, undefined, "1 colher de sopa")] }]),
  slot("17:45", "Pré-treino", [{ items: [it("Batata doce cozida", 150, 77, 0.6, 18, 0.1), it("Frango desfiado", 80, 160, 32, 0, 3)] }]),
  slot("20:00", "Pós-treino / Jantar", [
    { items: [it("Arroz branco cozido", 150, 128, 2.5, 28, 0.2), it("Tilápia grelhada", 160, 128, 26, 0, 2.6), it("Brócolis cozido", 100, 25, 2.1, 4.4, 0.5), it("Azeite de oliva extra virgem", 5, 884, 0, 0, 100)] },
    { items: [it("Omelete com 3 ovos, espinafre e tomate", 180, 150, 11, 2, 10), it("Pão integral", 50, 253, 9, 49, 3, undefined, "2 fatias")] },
    { items: [it("Wrap integral com atum, alface e cenoura", 200, 180, 15, 20, 4)] },
  ]),
  slot("22:30", "Ceia", [{ items: [it("Iogurte grego zero", 100, 60, 10, 4, 0.5), it("Castanha-do-pará", 10, 643, 14, 15, 63, undefined, "2 unidades")] }]),
];
const dayDescanso = dayTreino.filter((_, i) => i !== 4).map((s) => ({ ...s, id: id() }));

const plan: PlanDocument = {
  days: [{ id: "d1", name: "Dia de treino", weekdays: [], slots: dayTreino }, { id: "d2", name: "Dia de descanso", weekdays: [], slots: dayDescanso }],
  guidance: "Beba pelo menos 3 litros de água por dia, mais nos dias de treino.\nPrefira temperos naturais (alho, cebola, ervas) e evite caldos prontos.\nEm eventos sociais, mantenha a proteína e reduza o carboidrato da refeição seguinte.\nSuplementos: creatina 5 g por dia, em qualquer horário, inclusive nos dias de descanso.\nDúvidas, me chame pelo WhatsApp.",
  showNutrientsToPatient: true, waterGoalMl: 3000,
};
const pro = { fullName: "Mariana Exemplo Souza", crn: "CRN-3 00000", phone: "(11) 90000-0000", instagram: "nutri.exemplo", email: "contato@exemplo.com" };

async function main() {
  const totalsByDay = Object.fromEntries(plan.days.map((d) => [d.id, computeDay(d)]));
  writeFileSync(path.join(out, "plano-2-cardapios.pdf"), await renderPlanPdf({ patientName: "Paciente Fictício da Silva", versionNumber: 3, validFrom: "2026-12-11", document: plan, totalsByDay, professional: pro }));
  const simples: PlanDocument = { days: [{ id: "u", name: "", weekdays: [], slots: dayTreino }], guidance: "", showNutrientsToPatient: false };
  writeFileSync(path.join(out, "plano-simples.pdf"), await renderPlanPdf({ patientName: "Ana Fictícia", versionNumber: 1, validFrom: "2026-12-11", document: simples, totalsByDay: {}, professional: pro }));

  // Refeições sem horário + com horário: salvo (com horário em folha nova) e visualizar (corrido)
  const semHora = [slot("", "Opções de lanche", [{ items: [it("Fruta da estação", 120, 60, 1, 15, 0.2)] }], "Use quando o lanche atrasar."), slot("", "Antes de dormir", [{ items: [it("Chá de camomila", 200, 1, 0, 0, 0)] }])];
  const misto: PlanDocument = { days: [{ id: "m", name: "", weekdays: [], slots: [...semHora, ...dayTreino] }], guidance: plan.guidance, showNutrientsToPatient: false };
  writeFileSync(path.join(out, "plano-misto-salvo.pdf"), await renderPlanPdf({ patientName: "Ana Fictícia", versionNumber: 1, validFrom: "2026-12-14", document: misto, totalsByDay: {}, professional: pro }));
  writeFileSync(path.join(out, "plano-misto-visualizar.pdf"), await renderPlanPdf({ patientName: "Ana Fictícia", versionNumber: 1, validFrom: "2026-12-14", document: misto, totalsByDay: {}, professional: pro }, { continuous: true }));
  writeFileSync(path.join(out, "plano-2-cardapios-visualizar.pdf"), await renderPlanPdf({ patientName: "Paciente Fictício da Silva", versionNumber: 3, validFrom: "2026-12-11", document: plan, totalsByDay, professional: pro }, { continuous: true }));

  // Caso extremo: refeição maior que uma página e orientações longas
  const big = slot("12:00", "Almoço livre com muitas opções", Array.from({ length: 6 }, (_, k) => ({ items: dayTreino[2].options[k % 2].items.concat(dayTreino[0].options[0].items), notes: k % 2 ? "Troque o tempero conforme a preferência." : undefined })), "Refeição com muitas substituições para testar a quebra de página.");
  const extremo: PlanDocument = { days: [{ id: "e", name: "", weekdays: [], slots: [...dayTreino.slice(0, 2), big, ...dayTreino.slice(3)] }], guidance: Array.from({ length: 14 }, (_, k) => `- Orientação ${k + 1}: ${plan.guidance!.split("\n")[k % 5]}`).join("\n"), showNutrientsToPatient: false };
  writeFileSync(path.join(out, "plano-extremo.pdf"), await renderPlanPdf({ patientName: "Paciente com Nome Bem Comprido para Testar o Cabeçalho do Documento", versionNumber: 1, validFrom: "2026-12-11", document: extremo, totalsByDay: {}, professional: pro }));

  // Avaliações
  const mk = (i: number, n: number): AssessmentLike => {
    const d = new Date(Date.UTC(2025, 0, 10)); d.setUTCDate(d.getUTCDate() + Math.round(i * (700 / Math.max(1, n - 1))));
    const t = i / Math.max(1, n - 1);
    const c = (base: number, drift: number) => +(base + drift * t + Math.sin(i) * 0.4).toFixed(1);
    return {
      id: id(), date: d.toISOString().slice(0, 10), weightKg: c(92, -10), heightCm: 178, method: i === Math.floor(n / 2) && n > 4 ? "JP3" : "JP7",
      circumferences: { arm_relaxed: { right: c(36, 1), left: c(35.5, 1) }, arm_flexed: { right: c(39, 1.5), left: c(38.5, 1.5) }, forearm: { right: c(29, 0.5), left: c(28.6, 0.5) }, neck: { value: c(41, -1) }, chest: { value: c(108, -3) }, waist: { value: c(98, -11) }, abdomen: { value: c(102, -12) }, hip: { value: c(106, -6) }, thigh_medial: { right: c(60, -2), left: c(59.5, -2) }, calf: { right: c(39, 0.3), left: c(38.8, 0.3) } },
      skinfolds: { biceps: c(9, -3), abdominal: c(32, -14), triceps: c(15, -5), suprailiac: c(24, -10), midaxillary: c(18, -7), subscapular: c(22, -8), chest: c(16, -7), thigh: c(20, -6), calf: c(12, -3) },
      bioimpedance: null, result: null,
    };
  };
  const patient = { sex: "M" as const, birthDate: "1990-05-05" };
  for (const n of [2, 4, 12, 60]) {
    const list = Array.from({ length: n }, (_, i) => mk(i, n));
    writeFileSync(path.join(out, `avaliacoes-${n}.pdf`), await renderAssessmentComparisonPdf({ patientName: "Paciente Fictício da Silva", c: compareAssessments(list, patient) }));
  }

  // Financeiro
  const rpro = { fullName: pro.fullName, crn: pro.crn, cpf: "000.000.000-00", phone: pro.phone, address: "Rua Exemplo, 123, sala 45, Centro, São Paulo/SP, 01000-000", city: "São Paulo" };
  writeFileSync(path.join(out, "recibo.pdf"), await renderReceiptPdf({ number: 12, description: "pacote trimestral de acompanhamento nutricional esportivo", amountCents: 145000, entryDate: "2026-12-11", method: "pix", sessionsIncluded: 3, payerName: "Paciente Fictício da Silva", payerCpf: "00000000000", professional: rpro }));
  const entries: ReportEntry[] = [];
  const nomes = ["Ana Fictícia", "Bruno Exemplo", "Carla Teste Sobrenome Comprido de Oliveira", "Diego Modelo", "Elisa Amostra"];
  for (let m = 1; m <= 12; m++) for (let k = 0; k < 6; k++) {
    const desp = k === 5;
    entries.push({ kind: desp ? "despesa" : "receita", entryDate: `2026-${String(m).padStart(2, "0")}-${String(3 + k * 4).padStart(2, "0")}`, description: desp ? "Aluguel do consultório e condomínio" : k % 2 ? "Consulta de retorno" : "Pacote trimestral de acompanhamento esportivo", patientName: desp ? null : nomes[k % 5], patientCpf: desp ? null : k === 3 ? null : "12345678901", method: ["pix", "credito", "dinheiro", "transferencia", "debito", "boleto"][k], paid: k !== 2, amountCents: desp ? 180000 : k % 2 ? 25000 : 145000 });
  }
  const tot = (es: ReportEntry[]): ReportTotals => {
    const rec = es.filter((e) => e.kind === "receita"); const desp = es.filter((e) => e.kind === "despesa").reduce((s, e) => s + e.amountCents, 0);
    const recebido = rec.filter((e) => e.paid).reduce((s, e) => s + e.amountCents, 0); const all = rec.reduce((s, e) => s + e.amountCents, 0);
    return { receitasCents: all, recebidoCents: recebido, aReceberCents: all - recebido, despesasCents: desp, saldoCents: recebido - desp };
  };
  const months = Array.from({ length: 12 }, (_, i) => tot(entries.filter((e) => +e.entryDate.slice(5, 7) === i + 1)));
  writeFileSync(path.join(out, "financeiro-ano.pdf"), await renderFinancePdf({ year: 2026, month: null, total: tot(entries), months, entries, professional: rpro }));
  const dez = entries.filter((e) => e.entryDate.startsWith("2026-12"));
  writeFileSync(path.join(out, "financeiro-mes.pdf"), await renderFinancePdf({ year: 2026, month: 12, total: tot(dez), months, entries: dez, professional: rpro }));
  console.log("ok", out);
}
main();
