import { describe, expect, it } from "vitest";
import { computeItems, computeDay, emptyPlan, addDay, addSlot, setMealFromTemplate, offerAlternative, optionFromTemplate, setItemQuantity, removeItem, historyInit, historyPush, historyUndo, subtractTotals, sumTotals, setReferenceOption, type MealTemplateVersion, referenceOption } from "../src";
import { ARROZ, FEIJAO, FRANGO, item, PAO, WHEY } from "./fixtures";

/*
 * Resultados esperados calculados À MÃO, independentemente do motor:
 * Almoço A = arroz 100 g + feijão 80 g + frango 120 g
 *   kcal = 128 + 76*0.8 + 159*1.2 = 128 + 60.8 + 190.8 = 379.6
 *   PTN  = 2.5 + 3.84 + 38.4 = 44.74 ; CHO = 28.1 + 10.88 + 0 = 38.98 ; LIP = 0.2 + 0.4 + 3.0 = 3.6
 * Almoço B = arroz 150 g + feijão 80 g + frango 180 g
 *   kcal = 192 + 60.8 + 286.2 = 539.0 ; PTN = 3.75 + 3.84 + 57.6 = 65.19
 *   CHO = 42.15 + 10.88 = 53.03 ; LIP = 0.3 + 0.4 + 4.5 = 5.2
 */
const A_EXPECTED = { kcal: 379.6, p: 44.74, c: 38.98, l: 3.6 };
const B_EXPECTED = { kcal: 539.0, p: 65.19, c: 53.03, l: 5.2 };

const version = (id: string, items: ReturnType<typeof item>[]): MealTemplateVersion => ({ id: `v_${id}`, templateId: id, versionNumber: 1, items, createdAt: "2026-01-01" });
const almocoA = version("almA", [item(ARROZ, 100), item(FEIJAO, 80), item(FRANGO, 120)]);
const almocoB = version("almB", [item(ARROZ, 150), item(FEIJAO, 80), item(FRANGO, 180)]);
const cafe = version("cafe", [item(PAO, 1, "unidade", { label: "unidade", grams: 50 }), item(WHEY, 30)]);

describe("motor: refeições com valores conhecidos (TACO)", () => {
  it("almoço A confere com cálculo manual", () => {
    const t = computeItems(almocoA.items);
    expect(t.energy_kcal.value).toBeCloseTo(A_EXPECTED.kcal, 6);
    expect(t.protein_g.value).toBeCloseTo(A_EXPECTED.p, 6);
    expect(t.carbohydrate_g.value).toBeCloseTo(A_EXPECTED.c, 6);
    expect(t.lipids_g.value).toBeCloseTo(A_EXPECTED.l, 6);
  });
  it("almoço B confere com cálculo manual", () => {
    const t = computeItems(almocoB.items);
    expect(t.energy_kcal.value).toBeCloseTo(B_EXPECTED.kcal, 6);
    expect(t.protein_g.value).toBeCloseTo(B_EXPECTED.p, 6);
  });
  it("medida caseira e produto por rótulo (base 30 g)", () => {
    const t = computeItems(cafe.items);
    // pão 50 g = 150 kcal; whey 30 g = 120 kcal (rótulo por porção de 30 g)
    expect(t.energy_kcal.value).toBeCloseTo(270, 6);
    expect(t.protein_g.value).toBeCloseTo(4 + 24, 6);
  });
  it("distingue desconhecido de zero", () => {
    const t = computeItems([item(FRANGO, 100)]);
    expect(t.carbohydrate_g).toEqual({ value: 0, complete: true, trace: false });
    expect(t.dietary_fiber_g.value).toBeNull();
    expect(t.dietary_fiber_g.complete).toBe(false);
    const t2 = computeItems([item(FRANGO, 100), item(ARROZ, 100)]);
    expect(t2.dietary_fiber_g.value).toBeCloseTo(1.6);
    expect(t2.dietary_fiber_g.complete).toBe(false); // soma parcial sinalizada
  });
  it("ml sem equivalência não inventa valor", () => {
    const t = computeItems([item(ARROZ, 100, "ml")]);
    expect(t.energy_kcal.value).toBeNull();
  });
});

describe("editor + motor: montar o dia, trocar, alternativa, desfazer", () => {
  let doc = emptyPlan();
  const d = addDay(doc, "Dia de treino");
  doc = d.doc;
  const s1 = addSlot(doc, d.dayId, "cafe", "07:00"); doc = s1.doc;
  const s2 = addSlot(doc, d.dayId, "almoco", "12:30"); doc = s2.doc;
  const day = () => doc.days[0];

  it("soma após cada escolha", () => {
    doc = setMealFromTemplate(doc, d.dayId, s1.slotId, "Café", cafe);
    expect(computeDay(day()).energy_kcal.value).toBeCloseTo(270, 6);
    doc = setMealFromTemplate(doc, d.dayId, s2.slotId, "Almoço A", almocoA);
    expect(computeDay(day()).energy_kcal.value).toBeCloseTo(270 + A_EXPECTED.kcal, 6);
  });

  it("trocar A por B: total novo = total anterior − A + B", () => {
    const before = computeDay(day());
    doc = setMealFromTemplate(doc, d.dayId, s2.slotId, "Almoço B", almocoB);
    const after = computeDay(day());
    const expected = sumTotals([subtractTotals(before, computeItems(almocoA.items)), computeItems(almocoB.items)]);
    for (const k of ["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g"] as const)
      expect(after[k].value).toBeCloseTo(expected[k].value!, 9);
    expect(after.energy_kcal.value).toBeCloseTo(270 + B_EXPECTED.kcal, 6);
  });

  it("ajustar só o arroz do paciente não altera o modelo da biblioteca", () => {
    const slot = day().slots.find((s) => s.id === s2.slotId)!;
    const opt = referenceOption(slot)!;
    const arroz = opt.items.find((i) => i.food.foodId === "taco:3")!;
    doc = setItemQuantity(doc, d.dayId, s2.slotId, opt.id, arroz.id, 120);
    expect(almocoB.items[0].quantity).toBe(150); // modelo intacto
    expect(computeDay(day()).energy_kcal.value).toBeCloseTo(270 + B_EXPECTED.kcal - 128 * 0.3, 6);
    expect(referenceOption(day().slots[1])!.modified).toBe(true);
  });

  it("alternativa não soma junto; simulação troca uma pela outra", () => {
    const before = computeDay(day()).energy_kcal.value!;
    doc = offerAlternative(doc, d.dayId, s2.slotId, optionFromTemplate("Almoço A", almocoA));
    expect(computeDay(day()).energy_kcal.value).toBeCloseTo(before, 9);
    const alt = day().slots[1].options[1];
    const sim = computeDay(day(), { [s2.slotId]: alt.id }).energy_kcal.value!;
    expect(sim).toBeCloseTo(270 + A_EXPECTED.kcal, 6);
    const swapped = setReferenceOption(doc, d.dayId, s2.slotId, alt.id);
    expect(computeDay(swapped.days[0]).energy_kcal.value).toBeCloseTo(270 + A_EXPECTED.kcal, 6);
  });

  it("remover um item desfaz exatamente sua contribuição; desfazer restaura", () => {
    let h = historyInit(doc);
    const before = computeDay(day()).energy_kcal.value!;
    const opt = referenceOption(day().slots[1])!;
    const frango = opt.items.find((i) => i.food.foodId === "taco:410")!;
    h = historyPush(h, removeItem(doc, d.dayId, s2.slotId, opt.id, frango.id), "remover frango");
    expect(computeDay(h.present.days[0]).energy_kcal.value).toBeCloseTo(before - 159 * 1.8, 9);
    h = historyUndo(h);
    expect(computeDay(h.present.days[0]).energy_kcal.value).toBeCloseTo(before, 12);
  });
});
