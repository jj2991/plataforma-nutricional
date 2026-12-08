/**
 * Avaliação física: dobras cutâneas (Jackson–Pollock 7), conversão densidade → %gordura,
 * IMC e circunferências. Fontes e populações documentadas em docs/calculos.md.
 */
import type { Sex } from "./energy";

export const JP7_SITES = {
  chest: "Peitoral",
  midaxillary: "Axilar média",
  triceps: "Tríceps",
  subscapular: "Subescapular",
  abdominal: "Abdominal",
  suprailiac: "Suprailíaca",
  thigh: "Coxa",
} as const;
export type JP7Site = keyof typeof JP7_SITES;
export const JP7_SITE_KEYS = Object.keys(JP7_SITES) as JP7Site[];

export const JP7_REFERENCES = {
  M: {
    equation: "DC = 1,112 − 0,00043499·ΣD + 0,00000055·ΣD² − 0,00028826·idade",
    source: "Jackson AS, Pollock ML. Br J Nutr. 1978;40(3):497-504.",
    population: "Homens 18–61 anos (amostra de 308 homens, população geral norte-americana)",
  },
  F: {
    equation: "DC = 1,097 − 0,00046971·ΣD + 0,00000056·ΣD² − 0,00012828·idade",
    source: "Jackson AS, Pollock ML, Ward A. Med Sci Sports Exerc. 1980;12(3):175-81.",
    population: "Mulheres 18–55 anos (amostra de 249 mulheres, população geral norte-americana)",
  },
  siri: { equation: "%G = (495 / DC) − 450", source: "Siri WE. 1961. Techniques for measuring body composition." },
  brozek: { equation: "%G = (4,57 / DC − 4,142) × 100", source: "Brozek J et al. Ann N Y Acad Sci. 1963;110:113-40." },
} as const;

export type SkinfoldsMm = Partial<Record<JP7Site, number | null>>;

export type JP7Result =
  | { status: "parcial"; missing: string[] }
  | {
      status: "completa";
      sumMm: number;
      bodyDensity: number;
      bodyFatPct: number;
      conversion: "siri" | "brozek";
      equation: string;
      conversionEquation: string;
      source: string;
      population: string;
      outsideValidatedAge: boolean;
      fatMassKg: number | null;
      leanMassKg: number | null;
    };

export function jacksonPollock7(input: {
  sex: Sex;
  ageYears: number;
  skinfolds: SkinfoldsMm;
  weightKg?: number | null;
  conversion?: "siri" | "brozek";
}): JP7Result {
  const missing: string[] = [];
  for (const k of JP7_SITE_KEYS) {
    const v = input.skinfolds[k];
    if (v === null || v === undefined || !(v > 0)) missing.push(JP7_SITES[k]);
  }
  if (!(input.ageYears > 0)) missing.push("Idade");
  if (input.sex !== "M" && input.sex !== "F") missing.push("Sexo");
  if (missing.length) return { status: "parcial", missing };
  const S = JP7_SITE_KEYS.reduce((s, k) => s + (input.skinfolds[k] as number), 0);
  const a = input.ageYears;
  const bd =
    input.sex === "M"
      ? 1.112 - 0.00043499 * S + 0.00000055 * S * S - 0.00028826 * a
      : 1.097 - 0.00046971 * S + 0.00000056 * S * S - 0.00012828 * a;
  const conv = input.conversion ?? "siri";
  const pct = conv === "siri" ? 495 / bd - 450 : (4.57 / bd - 4.142) * 100;
  const ref = JP7_REFERENCES[input.sex];
  const maxAge = input.sex === "M" ? 61 : 55;
  const fat = input.weightKg ? (input.weightKg * pct) / 100 : null;
  return {
    status: "completa",
    sumMm: S,
    bodyDensity: bd,
    bodyFatPct: pct,
    conversion: conv,
    equation: ref.equation,
    conversionEquation: JP7_REFERENCES[conv].equation,
    source: `${ref.source} Conversão: ${JP7_REFERENCES[conv].source}`,
    population: ref.population,
    outsideValidatedAge: a < 18 || a > maxAge,
    fatMassKg: fat,
    leanMassKg: fat !== null && input.weightKg ? input.weightKg - fat : null,
  };
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiClass(v: number): string {
  if (v < 18.5) return "Baixo peso";
  if (v < 25) return "Eutrofia";
  if (v < 30) return "Sobrepeso";
  if (v < 35) return "Obesidade grau I";
  if (v < 40) return "Obesidade grau II";
  return "Obesidade grau III";
}

/** Circunferências: lado direito/esquerdo quando aplicável e ponto anatômico. */
export const CIRCUMFERENCES = {
  arm_relaxed: { label: "Braço relaxado", sided: true, point: "Ponto médio acrômio-olécrano" },
  arm_flexed: { label: "Braço contraído", sided: true, point: "Maior perímetro em flexão" },
  forearm: { label: "Antebraço", sided: true, point: "Maior perímetro" },
  thigh_proximal: { label: "Coxa proximal", sided: true, point: "Abaixo da prega glútea" },
  thigh_medial: { label: "Coxa medial", sided: true, point: "Ponto médio trocânter-patela" },
  calf: { label: "Panturrilha", sided: true, point: "Maior perímetro" },
  chest: { label: "Tórax", sided: false, point: "Linha mamilar" },
  waist: { label: "Cintura", sided: false, point: "Menor perímetro entre costela e crista ilíaca" },
  abdomen: { label: "Abdômen", sided: false, point: "Cicatriz umbilical" },
  hip: { label: "Quadril", sided: false, point: "Maior protuberância glútea" },
} as const;
export type CircumferenceKey = keyof typeof CIRCUMFERENCES;
export interface CircumferenceValue {
  right?: number | null;
  left?: number | null;
  value?: number | null; // para medidas sem lado
  point?: string | null; // ponto anatômico efetivamente medido
}

export function waistHipRatio(waist?: number | null, hip?: number | null): number | null {
  return waist && hip ? waist / hip : null;
}

/** Sinaliza quando a comparação entre duas avaliações mistura métodos diferentes. */
export function methodChanged(a: { method?: string | null }, b: { method?: string | null }): boolean {
  return (a.method ?? "") !== (b.method ?? "");
}
