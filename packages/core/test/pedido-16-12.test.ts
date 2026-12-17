import { describe, expect, it } from "vitest";
import { armAreas, calculateEnergy, calculateEnergyAverage, classifyAssessment, compositionSummary, deurenberg, energyFormulaLabel, kyleBia, leeMuscleMass, pregnancyKcal } from "../src";

describe("pedido do Jorge (16/12)", () => {
  it("área muscular e de gordura do braço (Frisancho; AMB corrigida por Heymsfield)", () => {
    const r = armAreas(30, 10, "M")!;
    const cmb = 30 - Math.PI * 1;
    expect(r.cmb).toBeCloseTo(cmb, 6);
    expect(r.amb).toBeCloseTo(cmb ** 2 / (4 * Math.PI), 6);
    expect(r.ambCorrected).toBeCloseTo(r.amb - 10, 6);
    expect(r.agb).toBeCloseTo(900 / (4 * Math.PI) - r.amb, 6);
    expect(armAreas(null, 10, "M")).toBeNull();
  });
  it("fórmulas para idosos: Deurenberg e Kyle", () => {
    const d = deurenberg({ sex: "F", ageYears: 70, bmi: 25 });
    expect(d.status === "completa" && d.bodyFatPct).toBeCloseTo(1.2 * 25 + 0.23 * 70 - 5.4, 6);
    const k = kyleBia({ sex: "M", weightKg: 70, heightCm: 170, resistance: 500, reactance: 50 });
    const ffm = -4.104 + (0.518 * 170 ** 2) / 500 + 0.231 * 70 + 0.13 * 50 + 4.229;
    expect(k.status === "completa" && k.bodyFatPct).toBeCloseTo(((70 - ffm) / 70) * 100, 6);
    expect(kyleBia({ sex: "M", weightKg: 70, heightCm: 170 }).status).toBe("parcial");
    const s = compositionSummary({ sex: "F", ageYears: 70, weightKg: 62.5, heightCm: 158, method: "DEURENBERG" });
    expect(s.fatPct).not.toBeNull();
    expect(leeMuscleMass({ sex: "M", ageYears: 65, heightCm: 170, armCm: 30, tricepsMm: 10, thighCm: 50, thighMm: 15, calfCm: 36, calfMm: 8 })).toBeGreaterThan(15);
  });
  it("classificação: IMC do idoso (Lipschitz), % de gordura (Lohman), RCQ (OMS)", () => {
    const rows = classifyAssessment({ sex: "M", ageYears: 65, bmi: 28, fatPct: 26, waistCm: 100, hipCm: 105, calfCm: 30 });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.imc.situation).toBe("Sobrepeso");
    expect(by.pmg.situation).toMatch(/obesidade/);
    expect(by.rcq.value).toBeCloseTo(100 / 105, 6);
    expect(by.rcq.tone).toBe("risco");
    expect(by.panturrilha.tone).toBe("risco");
    expect(classifyAssessment({ sex: "F", ageYears: 30, bmi: 22, fatPct: 23, waistCm: 70, hipCm: 95 }).find((r) => r.key === "pmg")!.situation).toBe("Média");
  });
  it("gasto energético: Cunningham, gestante e média das fórmulas", () => {
    const p = { sex: "F" as const, ageYears: 30, weightKg: 60, heightCm: 165, fatFreeMassKg: 45 };
    const c = calculateEnergy("cunningham_1980", p, { activityFactor: 1 });
    expect(c.bmrKcal).toBeCloseTo(500 + 22 * 45, 6);
    expect(pregnancyKcal({ trimester: 2, reference: "iom_2005" })).toBe(340);
    expect(pregnancyKcal({ trimester: 3, reference: "fao_2004" })).toBe(475);
    const g = calculateEnergy("mifflin_st_jeor", p, { activityFactor: 1.2, pregnancy: { trimester: 3, reference: "iom_2005" } });
    const base = calculateEnergy("mifflin_st_jeor", p, { activityFactor: 1.2 });
    expect(g.teeKcal! - base.teeKcal!).toBeCloseTo(452, 6);
    expect(energyFormulaLabel(g)).toMatch(/gestante 3º trimestre/);
    const m = calculateEnergyAverage(["harris_benedict_1919", "mifflin_st_jeor"], p, { activityFactor: 1.5, adjustmentKcal: -200 });
    const h = calculateEnergy("harris_benedict_1919", p, { activityFactor: 1.5 }).teeKcal!, mi = calculateEnergy("mifflin_st_jeor", p, { activityFactor: 1.5 }).teeKcal!;
    expect(m.teeKcal).toBeCloseTo((h + mi) / 2, 6);
    expect(m.targetKcal).toBeCloseTo((h + mi) / 2 - 200, 6);
    expect(m.average).toHaveLength(2);
    // Sem massa livre de gordura, Tinsley (MLG) fica de fora da média
    const sem = calculateEnergyAverage(["mifflin_st_jeor", "tinsley_2019_ffm"], { ...p, fatFreeMassKg: null }, { activityFactor: 1 });
    expect(sem.average).toHaveLength(1);
    expect(sem.skipped).toHaveLength(1);
  });
});

import { matchesQuery } from "../src";
describe("busca de refeições (16/12)", () => {
  it("acha por qualquer palavra e número inteiro, em qualquer ordem", () => {
    const n = "0 - carbo 050,50kcal / prot 30gr.";
    expect(matchesQuery(n, "prot 30")).toBe(true);
    expect(matchesQuery(n, "30 carbo 50")).toBe(true);
    expect(matchesQuery("0 - carbo 150,150kcal / prot 30gr.", "carbo 50 prot 30")).toBe(false);
    expect(matchesQuery("01 - pão 1 / ovo 1 / clara 2", "ovo clara")).toBe(true);
    expect(matchesQuery("Suplementação_performance_crea+beta", "performance beta")).toBe(true);
    expect(matchesQuery("Mandioca cozida", "aipim")).toBe(true);
  });
});

import { filterLibrary as _fl } from "../src/library";
describe("busca de refeições pelo nome (Jorge, 17/12)", () => {
  const mk = (name: string, food = "Pão francês") => ({ id: name, name, category: "lanche_tarde", tags: [], favorite: false, archived: false, groupName: null, currentVersion: { id: "v", templateId: name, versionNumber: 1, createdAt: "", items: [{ id: "i", quantity: 50, unit: "g", food: { foodId: "f", name: food, source: "TACO", basisGrams: 100, nutrients: {} } }] } }) as never;
  const list = [mk("01 - carbo 2 / pão 1"), mk("09 - pão 1 / doce"), mk("02 - pão 2 / prot 120gr"), mk("Lanche ovo", "Pão de forma"), mk("12 - pão 2 doce")];
  const names = (q: string) => _fl(list, { query: q }).map((t: { name: string }) => t.name);
  it("busca só pelo nome e acha qualquer palavra", () => {
    expect(names("doce")).toEqual(["09 - pão 1 / doce", "12 - pão 2 doce"]);
    expect(names("pão")).not.toContain("Lanche ovo");
  });
  it("prioriza as palavras em sequência na ordem digitada", () => {
    expect(names("pão 2").slice(0, 2)).toEqual(["02 - pão 2 / prot 120gr", "12 - pão 2 doce"]);
    expect(names("pão 2")).toContain("01 - carbo 2 / pão 1");
  });
});
