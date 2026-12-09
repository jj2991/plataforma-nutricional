/**
 * Valores esperados calculados à mão (Python, fora do código) a partir das equações publicadas.
 * Pessoa A: homem, 30 anos, 80 kg, 180 cm, MLG 68 kg. Pessoa B: mulher, 28 anos, 60 kg, 165 cm.
 */
import { describe, expect, it } from "vitest";
import { ACTIVITY_LEVELS, FORMULAS, activityKcalPerDay, calculateEnergy, eerCategoryForFactor, findFormula, skinfoldBodyFat, SKINFOLD_PROTOCOLS, durninCoefficients } from "../src";

const A = { sex: "M" as const, ageYears: 30, weightKg: 80, heightCm: 180, fatFreeMassKg: 68 };
const B = { sex: "F" as const, ageYears: 28, weightKg: 60, heightCm: 165 };
const bmr = (id: string, p: typeof A | typeof B) => findFormula(id)!.compute(p);

describe("fórmulas de TMB", () => {
  it("Harris & Benedict (1919)", () => { expect(bmr("harris_benedict_1919", A)).toBeCloseTo(1864.545, 2); expect(bmr("harris_benedict_1919", B)).toBeCloseTo(1403.1667, 3); });
  it("Henry & Rees (1991), faixas 18–30 e 30–60", () => {
    expect(bmr("henry_rees_1991", A)).toBeCloseTo(1634.76, 2); // 30 anos cai na faixa 30–60
    expect(bmr("henry_rees_1991", { ...A, ageYears: 25 })).toBeCloseTo(1739.92, 2);
    expect(bmr("henry_rees_1991", B)).toBeCloseTo(1300.638, 2);
  });
  it("Schofield (1985)", () => { expect(bmr("schofield_1985", A)).toBeCloseTo(1790.86, 2); expect(bmr("schofield_1985", B)).toBeCloseTo(1375.68, 2); });
  it("Mifflin-St Jeor (1990)", () => { expect(bmr("mifflin_st_jeor", A)).toBe(1780); expect(bmr("mifflin_st_jeor", B)).toBeCloseTo(1330.25, 2); });
  it("Tinsley MLG e P (2018)", () => { expect(bmr("tinsley_2019_ffm", A)).toBeCloseTo(2045.2, 2); expect(bmr("tinsley_2019_weight", A)).toBe(1994); });
  it("lista mostra as 7 fórmulas pedidas, na ordem", () => {
    expect(FORMULAS.filter((f) => !f.hidden).slice(0, 7).map((f) => f.name)).toEqual(["Harris & Benedict (1919)", "Henry & Rees (1991)", "Schofield (1985)", "Mifflin-St Jeor (1990)", "Tinsley (MLG) (2018)", "Tinsley (P) (2018)", "EER/IOM (2023)"]);
  });
});

describe("GET", () => {
  it("TMB × fator do nível de atividade", () => {
    const r = calculateEnergy("mifflin_st_jeor", A, { activityLevel: "moderada" });
    expect(r.bmrKcal).toBe(1780); expect(r.activityFactor).toBe(1.55); expect(r.teeKcal).toBeCloseTo(2759, 6);
  });
  it("EER 2023 dá o gasto total direto pela categoria", () => {
    expect(calculateEnergy("eer_iom_2023", A, { activityLevel: "sedentario" }).teeKcal).toBeCloseTo(2726.17, 2);
    expect(calculateEnergy("eer_iom_2023", A, { activityLevel: "moderada" }).teeKcal).toBeCloseTo(3126.32, 2);
    const r = calculateEnergy("eer_iom_2023", B, { activityLevel: "pouca" });
    expect(r.teeKcal).toBeCloseTo(2196.89, 2); expect(r.bmrKcal).toBeNull();
  });
  it("fator de injúria e atividades físicas", () => {
    const corrida = { met: 8.3, minutesPerSession: 60, sessionsPerWeek: 3 };
    expect(activityKcalPerDay(corrida, 80)).toBeCloseTo(250.2857, 3);
    const r = calculateEnergy("mifflin_st_jeor", A, { activityLevel: "sedentario", injuryFactor: 1.2, activities: [corrida], adjustmentKcal: -300 });
    expect(r.teeKcal).toBeCloseTo(1780 * 1.2 * 1.2 + 250.2857, 3);
    expect(r.targetKcal).toBeCloseTo(r.teeKcal! - 300, 6);
  });
  it("assinatura antiga (fator numérico) continua funcionando", () => {
    expect(calculateEnergy("mifflin_st_jeor", A, 1.55, 200).targetKcal).toBeCloseTo(2959, 6);
  });
  it("faixas de PAL do EER e níveis de atividade", () => {
    expect(ACTIVITY_LEVELS.map((a) => a.factor)).toEqual([1.2, 1.375, 1.55, 1.725, 1.9]);
    expect([1.2, 1.6, 1.7, 1.9].map(eerCategoryForFactor)).toEqual(["inactive", "low_active", "active", "very_active"]);
  });
  it("avisa idade fora da faixa e falta de MLG", () => {
    expect(calculateEnergy("mifflin_st_jeor", { ...A, ageYears: 15 }, { activityLevel: "pouca" }).warnings?.[0]).toMatch(/faixa/);
    expect(() => calculateEnergy("tinsley_2019_ffm", { ...A, fatFreeMassKg: null }, { activityLevel: "pouca" })).toThrow(/Faltam/);
  });
});

describe("protocolos de dobras", () => {
  const pct = (protocol: Parameters<typeof skinfoldBodyFat>[0]["protocol"], sex: "M" | "F", age: number, skinfolds: Record<string, number>) => {
    const r = skinfoldBodyFat({ protocol, sex, ageYears: age, skinfolds, weightKg: 80 });
    if (r.status !== "completa") throw new Error(r.missing.join());
    return r;
  };
  it("Guedes 3 dobras (homem: TR, SI, AB)", () => {
    const r = pct("GUEDES3", "M", 22, { triceps: 10, suprailiac: 15, abdominal: 20 });
    expect(r.sumMm).toBe(45); expect(r.bodyDensity).toBeCloseTo(1.0604956, 6); expect(r.bodyFatPct).toBeCloseTo(16.7629, 3);
  });
  it("Durnin & Womersley usa coeficientes da faixa etária", () => {
    expect(durninCoefficients("M", 25)).toEqual({ c: 1.1631, m: 0.0632 });
    expect(pct("DURNIN4", "M", 25, { biceps: 5, triceps: 10, subscapular: 15, suprailiac: 12 }).bodyFatPct).toBeCloseTo(16.7563, 3);
    expect(pct("DURNIN4", "F", 35, { biceps: 8, triceps: 14, subscapular: 16, suprailiac: 18 }).bodyFatPct).toBeCloseTo(29.7374, 3);
  });
  it("Faulkner dá % de gordura direto", () => {
    const r = pct("FAULKNER4", "M", 30, { triceps: 10, subscapular: 15, suprailiac: 20, abdominal: 25 });
    expect(r.bodyFatPct).toBeCloseTo(16.493, 6); expect(r.bodyDensity).toBeNull();
  });
  it("Petroski 4 dobras (homem e mulher)", () => {
    expect(pct("PETROSKI4", "M", 30, { subscapular: 15, triceps: 10, suprailiac: 20, calf: 8 }).bodyFatPct).toBeCloseTo(18.0148, 3);
    expect(pct("PETROSKI4", "F", 28, { midaxillary: 12, suprailiac: 15, thigh: 22, calf: 14 }).bodyFatPct).toBeCloseTo(21.9781, 3);
  });
  it("JP7 genérico bate com o cálculo já validado (ΣD 100 mm, 30 anos → 14,6%)", () => {
    const r = pct("JP7", "M", 30, { chest: 10, midaxillary: 12, triceps: 14, subscapular: 16, abdominal: 20, suprailiac: 14, thigh: 14 });
    expect(r.bodyFatPct).toBeCloseTo(14.6346, 3);
  });
  it("pede só as dobras do protocolo e avisa as que faltam", () => {
    expect(SKINFOLD_PROTOCOLS.find((p) => p.id === "GUEDES3")!.sites.F).toEqual(["thigh", "suprailiac", "subscapular"]);
    const r = skinfoldBodyFat({ protocol: "PETROSKI4", sex: "F", ageYears: 30, skinfolds: { midaxillary: 10, thigh: 20 } });
    expect(r.status).toBe("parcial"); if (r.status === "parcial") expect(r.missing).toEqual(["Supra-ilíaca", "Panturrilha medial"]);
  });
});
