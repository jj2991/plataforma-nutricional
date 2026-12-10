/**
 * Avaliação física: dobras cutâneas (Jackson–Pollock 7), conversão densidade → %gordura,
 * IMC e circunferências. Fontes e populações documentadas em docs/calculos.md.
 */
import type { Sex } from "./energy";

export const JP7_SITES = {
  chest: "Tórax",
  midaxillary: "Axilar média",
  triceps: "Tríceps",
  subscapular: "Subescapular",
  abdominal: "Abdominal",
  suprailiac: "Supra-ilíaca",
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

// ───── Protocolos de dobras cutâneas ─────
/** Todos os pontos de dobra usados pelos protocolos. */
export const SKINFOLD_SITES = {
  ...JP7_SITES,
  biceps: "Bíceps",
  calf: "Panturrilha medial",
} as const;
export type SkinfoldSite = keyof typeof SKINFOLD_SITES;
/** Ordem em que o nutricionista mede (tela de avaliação). */
export const SKINFOLD_ORDER: SkinfoldSite[] = ["biceps", "abdominal", "triceps", "suprailiac", "midaxillary", "subscapular", "chest", "thigh", "calf"];

/** Soma de todas as dobras preenchidas (independe do protocolo). */
export function skinfoldSum(v: SkinfoldValues): { sumMm: number; count: number } {
  let sum = 0, count = 0;
  for (const k of SKINFOLD_ORDER) { const x = v[k]; if (typeof x === "number" && x > 0) { sum += x; count++; } }
  return { sumMm: sum, count };
}
export type SkinfoldValues = Partial<Record<SkinfoldSite, number | null>>;

export type SkinfoldProtocolId = "JP7" | "JP3" | "GUEDES3" | "DURNIN4" | "FAULKNER4" | "PETROSKI4";

export interface SkinfoldProtocol {
  id: SkinfoldProtocolId;
  label: string;
  /** Dobras exigidas, por sexo. */
  sites: Record<Sex, SkinfoldSite[]>;
  equation: Record<Sex, string>;
  source: string;
  population: string;
  ageRange?: Record<Sex, [number, number]>;
  /** Devolve densidade corporal (g/ml) ou, se `directPct`, o % de gordura. */
  compute: (sex: Sex, age: number, sum: number) => number;
  directPct?: boolean;
}

const log10 = Math.log10;
/** Durnin & Womersley (1974): coeficientes c e m por faixa etária, D = c − m·log10(Σ4). */
const DW: Record<Sex, [number, number, number][]> = {
  // [idade máxima (inclusive), c, m]
  M: [[16, 1.1533, 0.0643], [19, 1.162, 0.063], [29, 1.1631, 0.0632], [39, 1.1422, 0.0544], [49, 1.162, 0.07], [200, 1.1715, 0.0779]],
  F: [[16, 1.1369, 0.0598], [19, 1.1549, 0.0678], [29, 1.1599, 0.0717], [39, 1.1423, 0.0632], [49, 1.1333, 0.0612], [200, 1.1339, 0.0645]],
};
export function durninCoefficients(sex: Sex, age: number): { c: number; m: number } {
  const [, c, m] = DW[sex].find(([max]) => age <= max)!;
  return { c, m };
}

export const SKINFOLD_PROTOCOLS: SkinfoldProtocol[] = [
  {
    id: "JP3", label: "3 dobras: Jackson & Pollock",
    sites: { M: ["chest", "abdominal", "thigh"], F: ["triceps", "suprailiac", "thigh"] },
    equation: {
      M: "DC = 1,10938 − 0,0008267·Σ + 0,0000016·Σ² − 0,0002574·idade (TX + AB + CX)",
      F: "DC = 1,0994921 − 0,0009929·Σ + 0,0000023·Σ² − 0,0001392·idade (TR + SI + CX)",
    },
    source: "Jackson AS, Pollock ML. Generalized equations for predicting body density of men. Br J Nutr. 1978;40(3):497-504. Jackson AS, Pollock ML, Ward A. Generalized equations for predicting body density of women. Med Sci Sports Exerc. 1980;12(3):175-81.",
    population: "Homens 18–61 e mulheres 18–55 anos, população geral norte-americana",
    ageRange: { M: [18, 61], F: [18, 55] },
    compute: (sex, age, S) => (sex === "M"
      ? 1.10938 - 0.0008267 * S + 0.0000016 * S * S - 0.0002574 * age
      : 1.0994921 - 0.0009929 * S + 0.0000023 * S * S - 0.0001392 * age),
  },
  {
    id: "GUEDES3", label: "3 dobras: Guedes (brasileiro)",
    sites: { M: ["triceps", "suprailiac", "abdominal"], F: ["thigh", "suprailiac", "subscapular"] },
    equation: { M: "DC = 1,17136 − 0,06706·log10(TR + SI + AB)", F: "DC = 1,16650 − 0,07063·log10(CX + SI + SE)" },
    source: "Guedes DP. Estudo da gordura corporal através da mensuração dos valores de densidade corporal e da espessura de dobras cutâneas em universitários. Dissertação (Mestrado) — UFSM; 1985.",
    population: "Universitários brasileiros, 17 a 27 anos",
    ageRange: { M: [17, 27], F: [17, 27] },
    compute: (sex, _age, S) => (sex === "M" ? 1.17136 - 0.06706 * log10(S) : 1.1665 - 0.07063 * log10(S)),
  },
  {
    id: "DURNIN4", label: "4 dobras: Durnin & Womersley",
    sites: { M: ["biceps", "triceps", "subscapular", "suprailiac"], F: ["biceps", "triceps", "subscapular", "suprailiac"] },
    equation: { M: "DC = c − m·log10(BI + TR + SE + SI), c e m pela faixa etária", F: "DC = c − m·log10(BI + TR + SE + SI), c e m pela faixa etária" },
    source: "Durnin JVGA, Womersley J. Body fat assessed from total body density and its estimation from skinfold thickness: measurements on 481 men and women aged from 16 to 72 years. Br J Nutr. 1974;32(1):77-97.",
    population: "Adultos escoceses de 16 a 72 anos (481 pessoas)",
    ageRange: { M: [16, 72], F: [16, 72] },
    compute: (sex, age, S) => { const { c, m } = durninCoefficients(sex, age); return c - m * log10(S); },
  },
  {
    id: "FAULKNER4", label: "4 dobras: Faulkner",
    sites: { M: ["triceps", "subscapular", "suprailiac", "abdominal"], F: ["triceps", "subscapular", "suprailiac", "abdominal"] },
    equation: { M: "%G = 0,153·(TR + SE + SI + AB) + 5,783", F: "%G = 0,153·(TR + SE + SI + AB) + 5,783" },
    source: "Faulkner JA. Physiology of swimming and diving. In: Falls H, ed. Exercise Physiology. Baltimore: Academic Press; 1968. Modificação de Yuhasz (1962).",
    population: "Atletas e adultos ativos (equação de uso comum em esportistas); dá o % de gordura direto",
    directPct: true,
    compute: (_sex, _age, S) => 0.153 * S + 5.783,
  },
  {
    id: "PETROSKI4", label: "4 dobras: Petroski (brasileiro)",
    sites: { M: ["subscapular", "triceps", "suprailiac", "calf"], F: ["midaxillary", "suprailiac", "thigh", "calf"] },
    equation: {
      M: "DC = 1,10726863 − 0,00081201·Σ + 0,00000212·Σ² − 0,00041761·idade (SE + TR + SI + PM)",
      F: "DC = 1,19547130 − 0,07513507·log10(Σ) − 0,00041072·idade (AX + SI + CX + PM)",
    },
    source: "Petroski EL. Desenvolvimento e validação de equações generalizadas para a estimativa da densidade corporal em adultos. Tese (Doutorado) — UFSM; 1995.",
    population: "Adultos brasileiros do sul do país, 18 a 66 anos (homens) e 18 a 51 anos (mulheres)",
    ageRange: { M: [18, 66], F: [18, 51] },
    compute: (sex, age, S) => (sex === "M"
      ? 1.10726863 - 0.00081201 * S + 0.00000212 * S * S - 0.00041761 * age
      : 1.1954713 - 0.07513507 * log10(S) - 0.00041072 * age),
  },
  {
    id: "JP7", label: "7 dobras: Jackson, Pollock & Ward",
    sites: { M: [...JP7_SITE_KEYS], F: [...JP7_SITE_KEYS] },
    equation: { M: JP7_REFERENCES.M.equation, F: JP7_REFERENCES.F.equation },
    source: `${JP7_REFERENCES.M.source} ${JP7_REFERENCES.F.source}`,
    population: "Homens 18–61 e mulheres 18–55 anos, população geral norte-americana",
    ageRange: { M: [18, 61], F: [18, 55] },
    compute: (sex, age, S) => (sex === "M"
      ? 1.112 - 0.00043499 * S + 0.00000055 * S * S - 0.00028826 * age
      : 1.097 - 0.00046971 * S + 0.00000056 * S * S - 0.00012828 * age),
  },
];
export const findSkinfoldProtocol = (id: string) => SKINFOLD_PROTOCOLS.find((p) => p.id === id);
export const isSkinfoldProtocol = (id: string | null | undefined): id is SkinfoldProtocolId => !!id && SKINFOLD_PROTOCOLS.some((p) => p.id === id);

export type SkinfoldResult =
  | { status: "parcial"; protocol: SkinfoldProtocolId; missing: string[] }
  | {
      status: "completa";
      protocol: SkinfoldProtocolId;
      sites: SkinfoldSite[];
      sumMm: number;
      bodyDensity: number | null;
      bodyFatPct: number;
      conversion: "siri" | "brozek" | null;
      equation: string;
      conversionEquation: string | null;
      source: string;
      population: string;
      outsideValidatedAge: boolean;
      fatMassKg: number | null;
      leanMassKg: number | null;
    };

/** Calcula % de gordura pelo protocolo escolhido, usando só as dobras que ele exige. */
export function skinfoldBodyFat(input: { protocol: SkinfoldProtocolId; sex: Sex; ageYears: number; skinfolds: SkinfoldValues; weightKg?: number | null; conversion?: "siri" | "brozek" }): SkinfoldResult {
  const p = findSkinfoldProtocol(input.protocol);
  if (!p) throw new Error(`Protocolo desconhecido: ${input.protocol}`);
  const sites = p.sites[input.sex];
  const missing: string[] = sites.filter((k) => { const v = input.skinfolds[k]; return v === null || v === undefined || !(v > 0); }).map((k) => SKINFOLD_SITES[k]);
  if (!(input.ageYears > 0)) missing.push("Idade");
  if (missing.length) return { status: "parcial", protocol: p.id, missing };
  const S = sites.reduce((s, k) => s + (input.skinfolds[k] as number), 0);
  const conv = p.directPct ? null : input.conversion ?? "siri";
  const raw = p.compute(input.sex, input.ageYears, S);
  const bd = p.directPct ? null : raw;
  const pct = p.directPct ? raw : conv === "brozek" ? (4.57 / raw - 4.142) * 100 : 495 / raw - 450;
  const [minA, maxA] = p.ageRange?.[input.sex] ?? [0, 200];
  const fat = input.weightKg ? (input.weightKg * pct) / 100 : null;
  return {
    status: "completa", protocol: p.id, sites, sumMm: S, bodyDensity: bd, bodyFatPct: pct, conversion: conv,
    equation: p.equation[input.sex], conversionEquation: conv ? JP7_REFERENCES[conv].equation : null,
    source: p.source, population: p.population, outsideValidatedAge: input.ageYears < minA || input.ageYears > maxA,
    fatMassKg: fat, leanMassKg: fat !== null && input.weightKg ? input.weightKg - fat : null,
  };
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Faixa de peso com IMC de eutrofia (OMS, 18,5 a 24,9 kg/m²) para a altura. */
export function idealWeightRange(heightCm: number): { min: number; max: number } {
  const m2 = (heightCm / 100) ** 2;
  return { min: 18.5 * m2, max: 24.9 * m2 };
}

/**
 * Weltman: % de gordura por circunferência abdominal, peso e altura (sem dobras).
 * Homens: Weltman et al., Hum Biol 1987. Mulheres: Weltman et al., Am J Clin Nutr 1988 (referências completas em WELTMAN.source).
 */
export const WELTMAN = {
  label: "Weltman (circunferência abdominal)",
  equation: {
    M: "%G = 0,31457·abdômen − 0,10969·peso + 10,8336",
    F: "%G = 0,11077·abdômen − 0,17666·altura + 0,14354·peso + 51,03301",
  },
  source: "Weltman A, Seip RL, Tran ZV. Practical assessment of body composition in adult obese males. Hum Biol. 1987;59(3):523-35. Weltman A, Levine S, Seip RL, Tran ZV. Accurate assessment of body composition in obese females. Am J Clin Nutr. 1988;48(5):1179-83.",
  population: "Adultos com obesidade (homens 24–68 anos; mulheres 20–60 anos)",
} as const;
export type WeltmanResult =
  | { status: "parcial"; missing: string[] }
  | { status: "completa"; bodyFatPct: number; equation: string; source: string; population: string; fatMassKg: number; leanMassKg: number };
export function weltman(input: { sex: Sex; abdomenCm?: number | null; weightKg?: number | null; heightCm?: number | null }): WeltmanResult {
  const missing: string[] = [];
  if (!(input.abdomenCm && input.abdomenCm > 0)) missing.push("Circunferência do abdômen");
  if (!(input.weightKg && input.weightKg > 0)) missing.push("Peso");
  if (input.sex === "F" && !(input.heightCm && input.heightCm > 0)) missing.push("Altura");
  if (missing.length) return { status: "parcial", missing };
  const a = input.abdomenCm!, w = input.weightKg!, h = input.heightCm ?? 0;
  const pct = input.sex === "M" ? 0.31457 * a - 0.10969 * w + 10.8336 : 0.11077 * a - 0.17666 * h + 0.14354 * w + 51.03301;
  const fat = (w * pct) / 100;
  return { status: "completa", bodyFatPct: pct, equation: WELTMAN.equation[input.sex], source: WELTMAN.source, population: WELTMAN.population, fatMassKg: fat, leanMassKg: w - fat };
}

export function bmiClass(v: number): string {
  if (v < 18.5) return "Baixo peso";
  if (v < 25) return "Eutrofia";
  if (v < 30) return "Sobrepeso";
  if (v < 35) return "Obesidade grau I";
  if (v < 40) return "Obesidade grau II";
  return "Obesidade grau III";
}

/** Circunferências na ordem em que o nutricionista mede (lado direito/esquerdo quando aplicável). */
export const CIRCUMFERENCES = {
  arm_relaxed: { label: "Braço relaxado", sided: true, group: "membros_sup" },
  arm_flexed: { label: "Braço contraído", sided: true, group: "membros_sup" },
  forearm: { label: "Antebraço", sided: true, group: "membros_sup" },
  wrist: { label: "Punho", sided: true, group: "membros_sup" },
  neck: { label: "Pescoço", sided: false, group: "tronco" },
  shoulder: { label: "Ombro", sided: false, group: "tronco" },
  chest: { label: "Peitoral", sided: false, group: "tronco" },
  waist: { label: "Cintura", sided: false, group: "tronco" },
  abdomen: { label: "Abdômen", sided: false, group: "tronco" },
  hip: { label: "Quadril", sided: false, group: "tronco" },
  thigh_proximal: { label: "Coxa proximal", sided: true, group: "membros_inf" },
  thigh_medial: { label: "Coxa média", sided: true, group: "membros_inf" },
  thigh_distal: { label: "Coxa distal", sided: true, group: "membros_inf" },
  calf: { label: "Panturrilha", sided: true, group: "membros_inf" },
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

/** Resumo da avaliação mostrado ao nutricionista (tela e linha do tempo). */
export interface CompositionSummary {
  bmi: number | null;
  bmiClass: string | null;
  idealWeight: { min: number; max: number } | null;
  fatPct: number | null;
  leanPct: number | null;
  fatKg: number | null;
  leanKg: number | null;
  skinfoldSumMm: number | null;
  skinfoldCount: number;
  methodLabel: string;
  missing: string[];
}

export function compositionSummary(input: {
  sex: Sex | null; ageYears: number | null; weightKg?: number | null; heightCm?: number | null; method?: string | null;
  skinfolds?: SkinfoldValues; abdomenCm?: number | null; bioFatPct?: number | null;
  /** % de gordura já calculado em outro sistema (ex.: importado do Dietbox), usado quando a fórmula não pode rodar */
  knownFatPct?: number | null;
}): CompositionSummary {
  const sex = input.sex, age = input.ageYears;
  const lacking = [!sex ? "sexo no cadastro" : null, age === null || Number.isNaN(age) ? "data de nascimento no cadastro" : null].filter((x): x is string => !!x);
  const w = input.weightKg ?? null, h = input.heightCm ?? null;
  const b = w && h ? bmi(w, h) : null;
  const sum = skinfoldSum(input.skinfolds ?? {});
  let fatPct: number | null = null; let missing: string[] = []; let methodLabel = "Não avaliada";
  const m = input.method ?? "";
  if ((isSkinfoldProtocol(m) || m === "WELTMAN") && lacking.length && !(m === "WELTMAN" && sex)) {
    methodLabel = isSkinfoldProtocol(m) ? findSkinfoldProtocol(m)!.label : WELTMAN.label;
    if (typeof input.knownFatPct === "number") fatPct = input.knownFatPct; else missing = lacking;
  } else if (isSkinfoldProtocol(m) && sex && age !== null) {
    const r = skinfoldBodyFat({ protocol: m, sex, ageYears: age, skinfolds: input.skinfolds ?? {}, weightKg: w });
    methodLabel = findSkinfoldProtocol(m)!.label;
    if (r.status === "completa") fatPct = r.bodyFatPct; else missing = r.missing;
  } else if (m === "WELTMAN" && sex) {
    const r = weltman({ sex, abdomenCm: input.abdomenCm, weightKg: w, heightCm: h });
    methodLabel = WELTMAN.label;
    if (r.status === "completa") fatPct = r.bodyFatPct; else missing = r.missing;
  } else if (m === "bioimpedancia") {
    methodLabel = "Bioimpedância";
    if (typeof input.bioFatPct === "number") fatPct = input.bioFatPct; else missing = ["% de gordura do aparelho"];
  } else if (typeof input.knownFatPct === "number") {
    methodLabel = "Importada"; fatPct = input.knownFatPct;
  }
  const fatKg = fatPct !== null && w ? (w * fatPct) / 100 : null;
  return {
    bmi: b, bmiClass: b ? bmiClass(b) : null, idealWeight: h ? idealWeightRange(h) : null,
    fatPct, leanPct: fatPct !== null ? 100 - fatPct : null, fatKg, leanKg: fatKg !== null && w ? w - fatKg : null,
    skinfoldSumMm: sum.count ? sum.sumMm : null, skinfoldCount: sum.count, methodLabel, missing,
  };
}
