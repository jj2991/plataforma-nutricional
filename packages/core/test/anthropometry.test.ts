import { describe, expect, it } from "vitest";
import { jacksonPollock7, bmi } from "../src";

describe("Jackson–Pollock 7 dobras", () => {
  it("homem 30 anos, ΣD = 100 mm (cálculo manual)", () => {
    // DC = 1.112 − 0.043499 + 0.0055 − 0.0086478 = 1.0653532
    // Siri: 495/1.0653532 − 450 = 14.6346 (conferido em calculadora independente)
    const r = jacksonPollock7({ sex: "M", ageYears: 30, weightKg: 80, skinfolds: { chest: 10, midaxillary: 12, triceps: 12, subscapular: 16, abdominal: 22, suprailiac: 14, thigh: 14 } });
    if (r.status !== "completa") throw new Error("esperava completa");
    expect(r.sumMm).toBe(100);
    expect(r.bodyDensity).toBeCloseTo(1.0653532, 9);
    expect(r.bodyFatPct).toBeCloseTo(495 / 1.0653532 - 450, 9);
    expect(r.bodyFatPct).toBeCloseTo(14.6346, 3);
    expect(r.fatMassKg).toBeCloseTo(80 * r.bodyFatPct / 100, 9);
  });
  it("mulher 25 anos, ΣD = 120 mm", () => {
    // DC = 1.097 − 0.0563652 + 0.008064 − 0.003207 = 1.0454918
    const r = jacksonPollock7({ sex: "F", ageYears: 25, skinfolds: { chest: 12, midaxillary: 14, triceps: 20, subscapular: 16, abdominal: 22, suprailiac: 16, thigh: 20 } });
    if (r.status !== "completa") throw new Error();
    expect(r.bodyDensity).toBeCloseTo(1.0454918, 9);
    expect(r.bodyFatPct).toBeCloseTo(23.4614, 3);
  });
  it("avaliação incompleta fica parcial e lista campos faltantes", () => {
    const r = jacksonPollock7({ sex: "M", ageYears: 30, skinfolds: { chest: 10, triceps: 12 } });
    expect(r.status).toBe("parcial");
    if (r.status === "parcial") expect(r.missing).toContain("Coxa");
  });
  it("IMC", () => expect(bmi(80, 180)).toBeCloseTo(24.691, 3));
});
