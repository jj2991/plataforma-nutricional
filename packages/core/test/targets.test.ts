import { describe, expect, it } from "vitest";
import { compare, redistributeRemaining, resolveTargets, setMacro, computeItems, calculateEnergy } from "../src";
import { ARROZ } from "./fixtures";

describe("metas de macronutrientes", () => {
  const base = { energyKcal: 2000, referenceWeightKg: 80, macros: { protein_g: { mode: "g_per_kg" as const, value: 2 } } };
  it("exemplo do briefing: 80 kg, 2000 kcal, 2 g/kg → 160 g, 640 kcal, 32%", () => {
    const r = resolveTargets(base);
    expect(r.macros.protein_g!.gPerDay).toBe(160);
    expect(r.macros.protein_g!.kcal).toBe(640);
    expect(r.macros.protein_g!.pctOfTargetEnergy).toBe(32);
    expect(r.unallocatedKcal).toBe(1360);
  });
  it("aceita g/dia e % e deriva as demais representações", () => {
    const t = setMacro(setMacro(base, "lipids_g", { mode: "pct_energy", value: 27 }), "carbohydrate_g", { mode: "g_per_day", value: 250 });
    const r = resolveTargets(t);
    expect(r.macros.lipids_g!.gPerDay).toBeCloseTo(60, 9); // 540 kcal / 9
    expect(r.macros.carbohydrate_g!.gPerKg).toBeCloseTo(3.125, 9);
    expect(r.macros.carbohydrate_g!.pctOfTargetEnergy).toBeCloseTo(50, 9);
    expect(r.unallocatedKcal).toBeCloseTo(2000 - 640 - 540 - 1000, 9);
    // editar um macro preserva os outros
    const t2 = setMacro(t, "protein_g", { mode: "g_per_kg", value: 1.8 });
    expect(resolveTargets(t2).macros.lipids_g!.gPerDay).toBeCloseTo(60, 9);
  });
  it("redistribuição só por ação explícita", () => {
    const t = setMacro(base, "lipids_g", { mode: "g_per_day", value: 60 });
    const r = resolveTargets(redistributeRemaining(t, "carbohydrate_g"));
    expect(r.unallocatedKcal).toBeCloseTo(0, 9);
    expect(r.macros.carbohydrate_g!.gPerDay).toBeCloseTo((2000 - 640 - 540) / 4, 9);
  });
  it("comparação meta × montado com denominadores identificados", () => {
    const tot = computeItems([{ id: "x", food: ARROZ, quantity: 500, unit: "g" }]);
    const rows = compare(tot, resolveTargets(base));
    const ptn = rows.find((r) => r.key === "protein_g")!;
    expect(ptn.assembled).toBeCloseTo(12.5, 9);
    expect(ptn.delta).toBeCloseTo(12.5 - 160, 9);
    expect(ptn.assembledGPerKg).toBeCloseTo(12.5 / 80, 9);
    expect(ptn.assembledPctOfAssembledKcal).toBeCloseTo((50 / 640) * 100, 9);
    expect(ptn.assembledPctOfTargetKcal).toBeCloseTo(2.5, 9);
  });
});

describe("fórmulas de gasto energético", () => {
  it("Mifflin-St Jeor homem 30 a, 80 kg, 180 cm = 1780 kcal", () => {
    const e = calculateEnergy("mifflin_st_jeor", { sex: "M", ageYears: 30, weightKg: 80, heightCm: 180 }, 1.55, -300);
    expect(e.bmrKcal).toBeCloseTo(1780, 9);
    expect(e.teeKcal).toBeCloseTo(2759, 9);
    expect(e.targetKcal).toBeCloseTo(2459, 9);
  });
  it("exige os parâmetros da fórmula", () => {
    expect(() => calculateEnergy("cunningham_1980", { sex: "M", ageYears: 30, weightKg: 80, heightCm: 180 }, 1.5)).toThrow(/massa livre de gordura/);
  });
});

import { addSlot, sortSlots as ordenar } from "../src";
describe("refeições sem horário", () => {
  it("ficam acima das com horário, na ordem de criação", () => {
    let doc = { days: [{ id: "d1", name: "", slots: [] }] } as unknown as Parameters<typeof addSlot>[0];
    const nomes: string[] = [];
    let t = 1000;
    const real = Date.now; Date.now = () => (t += 10);
    try {
      for (const [time, label] of [["12:00", "Almoço"], ["", "Sem 1"], ["07:00", "Café"], ["", "Sem 2"]]) doc = addSlot(doc, "d1", "outro", time, label).doc;
    } finally { Date.now = real; }
    for (const s of ordenar(doc.days[0].slots)) nomes.push(s.label);
    expect(nomes).toEqual(["Sem 1", "Sem 2", "Café", "Almoço"]);
  });
});
