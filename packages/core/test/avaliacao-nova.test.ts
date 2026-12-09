import { describe, expect, it } from "vitest";
import { idealWeightRange, skinfoldBodyFat, skinfoldSum, weltman } from "../src";

describe("Jackson & Pollock 3 dobras", () => {
  it("homem: tórax + abdominal + coxa", () => {
    const r = skinfoldBodyFat({ protocol: "JP3", sex: "M", ageYears: 30, skinfolds: { chest: 15, abdominal: 25, thigh: 20 }, weightKg: 80 });
    expect(r.status).toBe("completa");
    if (r.status !== "completa") return;
    const d = 1.10938 - 0.0008267 * 60 + 0.0000016 * 3600 - 0.0002574 * 30;
    expect(r.bodyDensity).toBeCloseTo(d, 10);
    expect(r.bodyFatPct).toBeCloseTo(495 / d - 450, 10);
    expect(r.bodyFatPct).toBeCloseTo(17.95, 1);
    expect(r.fatMassKg! + r.leanMassKg!).toBeCloseTo(80, 10);
  });
  it("mulher: tríceps + supra-ilíaca + coxa; falta dobra = parcial", () => {
    const r = skinfoldBodyFat({ protocol: "JP3", sex: "F", ageYears: 25, skinfolds: { triceps: 18, suprailiac: 14 } });
    expect(r.status).toBe("parcial");
    if (r.status === "parcial") expect(r.missing).toEqual(["Coxa"]);
  });
});

describe("Weltman", () => {
  it("homem e mulher pelas equações publicadas", () => {
    const m = weltman({ sex: "M", abdomenCm: 95, weightKg: 90 });
    expect(m.status === "completa" && m.bodyFatPct).toBeCloseTo(0.31457 * 95 - 0.10969 * 90 + 10.8336, 10);
    const f = weltman({ sex: "F", abdomenCm: 85, weightKg: 70, heightCm: 165 });
    expect(f.status === "completa" && f.bodyFatPct).toBeCloseTo(0.11077 * 85 - 0.17666 * 165 + 0.14354 * 70 + 51.03301, 10);
    expect(weltman({ sex: "F", abdomenCm: 85, weightKg: 70 }).status).toBe("parcial");
  });
});

it("soma de dobras e faixa de peso ideal", () => {
  expect(skinfoldSum({ biceps: 5, triceps: 10, calf: null, thigh: 0 })).toEqual({ sumMm: 15, count: 2 });
  const r = idealWeightRange(180);
  expect(r.min).toBeCloseTo(59.94, 2);
  expect(r.max).toBeCloseTo(80.676, 2);
});
