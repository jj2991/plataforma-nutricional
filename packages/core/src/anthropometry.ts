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
  /** Resistência e reactância (ohms, 50 kHz) para a equação de Kyle (bioimpedância em idosos) */
  bioR?: number | null; bioXc?: number | null;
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
  } else if (m === "DEURENBERG") {
    methodLabel = DEURENBERG.label;
    const r = deurenberg({ sex, ageYears: age, bmi: b });
    if (r.status === "completa") fatPct = r.bodyFatPct; else missing = r.missing;
  } else if (m === "KYLE_BIA") {
    methodLabel = KYLE.label;
    const r = kyleBia({ sex, weightKg: w, heightCm: h, resistance: input.bioR, reactance: input.bioXc });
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


// ───── Fórmulas para idosos (pedido do Jorge, 16/12) ─────
/** Rótulo de qualquer método de composição (dobras, circunferência, idosos, bioimpedância). */
export function compositionMethodLabel(m: string | null | undefined): string {
  if (!m) return "Não avaliada";
  if (m === "WELTMAN") return WELTMAN.label;
  if (m === "DEURENBERG") return DEURENBERG.label;
  if (m === "KYLE_BIA") return KYLE.label;
  if (m === "bioimpedancia") return "Bioimpedância";
  return findSkinfoldProtocol(m)?.label ?? m;
}
export const ELDERLY_AGE = 60;

/** Deurenberg: % de gordura pelo IMC, idade e sexo. Validada de 7 a 83 anos, inclusive idosos. */
export const DEURENBERG = {
  label: "Deurenberg (IMC e idade, idosos)",
  equation: "%G = 1,2·IMC + 0,23·idade − 10,8·sexo − 5,4 (sexo: homem = 1, mulher = 0)",
  source: "Deurenberg P, Weststrate JA, Seidell JC. Body mass index as a measure of body fatness: age- and sex-specific prediction formulas. Br J Nutr. 1991;65(2):105-14.",
  population: "1.229 pessoas de 7 a 83 anos (adultos e idosos)",
} as const;
export type SimpleFatResult = { status: "parcial"; missing: string[] } | { status: "completa"; bodyFatPct: number; fatFreeMassKg?: number };
export function deurenberg(i: { sex: Sex | null; ageYears: number | null; bmi: number | null }): SimpleFatResult {
  const missing = [!i.sex && "sexo no cadastro", i.ageYears == null && "data de nascimento no cadastro", !i.bmi && "peso e altura"].filter(Boolean) as string[];
  if (missing.length) return { status: "parcial", missing };
  return { status: "completa", bodyFatPct: 1.2 * i.bmi! + 0.23 * i.ageYears! - 10.8 * (i.sex === "M" ? 1 : 0) - 5.4 };
}

/** Kyle (equação de Genebra): massa livre de gordura por bioimpedância (R e Xc a 50 kHz). Validada de 22 a 94 anos. */
export const KYLE = {
  label: "Bioimpedância: Kyle (R e Xc, idosos)",
  equation: "MLG = −4,104 + 0,518·altura²/R + 0,231·peso + 0,130·Xc + 4,229·sexo (altura em cm; sexo: homem = 1)",
  source: "Kyle UG, Genton L, Karsegard L, Slosman DO, Pichard C. Single prediction equation for bioelectrical impedance analysis in adults aged 20–94 years. Nutrition. 2001;17(3):248-53.",
  population: "Adultos de 22 a 94 anos (343 pessoas saudáveis, validada com DEXA)",
} as const;
export function kyleBia(i: { sex: Sex | null; weightKg: number | null; heightCm: number | null; resistance?: number | null; reactance?: number | null }): SimpleFatResult {
  const missing = [!i.sex && "sexo no cadastro", !i.weightKg && "peso", !i.heightCm && "altura", !(i.resistance && i.resistance > 0) && "resistência (R)", !(i.reactance && i.reactance > 0) && "reactância (Xc)"].filter(Boolean) as string[];
  if (missing.length) return { status: "parcial", missing };
  const ffm = -4.104 + (0.518 * i.heightCm! ** 2) / i.resistance! + 0.231 * i.weightKg! + 0.13 * i.reactance! + 4.229 * (i.sex === "M" ? 1 : 0);
  return { status: "completa", bodyFatPct: ((i.weightKg! - ffm) / i.weightKg!) * 100, fatFreeMassKg: ffm };
}

/**
 * Lee: massa muscular esquelética por circunferências corrigidas pelas dobras (braço, coxa média, panturrilha).
 * MME = altura·(0,00744·CBc² + 0,00088·CCc² + 0,00441·CPc²) + 2,4·sexo − 0,048·idade + 7,8 (altura em m, sexo: homem = 1; ajuste étnico não aplicado).
 */
export const LEE_SOURCE = "Lee RC, Wang Z, Heo M, Ross R, Janssen I, Heymsfield SB. Total-body skeletal muscle mass: development and cross-validation of anthropometric prediction models. Am J Clin Nutr. 2000;72(3):796-803.";
export function leeMuscleMass(i: { sex: Sex | null; ageYears: number | null; heightCm: number | null; armCm?: number | null; tricepsMm?: number | null; thighCm?: number | null; thighMm?: number | null; calfCm?: number | null; calfMm?: number | null }): number | null {
  if (!i.sex || i.ageYears == null || !i.heightCm || !i.armCm || !i.tricepsMm || !i.thighCm || !i.thighMm || !i.calfCm || !i.calfMm) return null;
  const c = (g: number, mm: number) => g - Math.PI * (mm / 10);
  const arm = c(i.armCm, i.tricepsMm), thigh = c(i.thighCm, i.thighMm), calf = c(i.calfCm, i.calfMm);
  return (i.heightCm / 100) * (0.00744 * arm ** 2 + 0.00088 * thigh ** 2 + 0.00441 * calf ** 2) + 2.4 * (i.sex === "M" ? 1 : 0) - 0.048 * i.ageYears + 7.8;
}

// ───── Braço: área muscular e área de gordura ─────
/**
 * CMB = CB − π·DCT; AMB = (CB − π·DCT)² / 4π (Frisancho, 1981); AMB corrigida (Heymsfield, 1982): −10 cm² homens, −6,5 cm² mulheres.
 * AGB = área total do braço (CB²/4π) − AMB. CB em cm, dobra tricipital (DCT) em mm.
 */
export function armAreas(armCm: number | null | undefined, tricepsMm: number | null | undefined, sex: Sex | null): { cmb: number; amb: number; ambCorrected: number | null; agb: number } | null {
  if (!armCm || !tricepsMm || armCm <= 0 || tricepsMm <= 0) return null;
  const t = tricepsMm / 10;
  const cmb = armCm - Math.PI * t;
  const amb = cmb ** 2 / (4 * Math.PI);
  const total = armCm ** 2 / (4 * Math.PI);
  return { cmb, amb, ambCorrected: sex ? amb - (sex === "M" ? 10 : 6.5) : null, agb: total - amb };
}
/** Braço usado nas contas: braço relaxado direito (ou esquerdo, se só ele foi medido). */
export const armOf = (c: Record<string, { right?: number | null; left?: number | null; value?: number | null } | undefined> | null | undefined, k = "arm_relaxed") =>
  c?.[k]?.right ?? c?.[k]?.left ?? c?.[k]?.value ?? null;

// ───── Classificação dos resultados (só o nutricionista vê) ─────
export type Situation = "adequado" | "atencao" | "risco" | "info";
export interface ClassificationRow { key: string; label: string; value: number | null; unit: string; dec: number; reference: string; situation: string; tone: Situation; source: string }

/**
 * "Recomendação" (faixa de referência) e "Situação" de cada resultado da avaliação, por tabelas de referência:
 * IMC — OMS (1998) para adultos e Lipschitz (1994) para idosos; % de gordura — Lohman (1992);
 * cintura — OMS (1998); RCQ — OMS (2008); panturrilha em idosos — OMS (1995).
 */
export function classifyAssessment(i: {
  sex: Sex | null; ageYears: number | null; bmi: number | null; fatPct: number | null;
  waistCm?: number | null; hipCm?: number | null; calfCm?: number | null;
  armCm?: number | null; tricepsMm?: number | null; heightCm?: number | null; thighCm?: number | null; thighMm?: number | null; calfMm?: number | null;
}): ClassificationRow[] {
  const rows: ClassificationRow[] = [];
  const old = i.ageYears != null && i.ageYears >= ELDERLY_AGE;
  const sx = i.sex;
  if (i.bmi) {
    const b = i.bmi;
    if (old) rows.push({ key: "imc", label: "IMC (idoso)", value: b, unit: "kg/m²", dec: 1, reference: "22 a 27 kg/m²",
      situation: b < 22 ? "Baixo peso" : b <= 27 ? "Eutrofia" : "Sobrepeso", tone: b < 22 || b > 27 ? "atencao" : "adequado", source: "Lipschitz DA. Prim Care. 1994;21(1):55-67." });
    else rows.push({ key: "imc", label: "IMC", value: b, unit: "kg/m²", dec: 1, reference: "18,5 a 24,9 kg/m²",
      situation: bmiClass(b), tone: b < 18.5 ? "atencao" : b < 25 ? "adequado" : b < 30 ? "atencao" : "risco", source: "OMS. Obesity: preventing and managing the global epidemic. 1998." });
  }
  if (i.fatPct != null && sx) {
    const f = i.fatPct;
    const [lo, avg, hi] = sx === "M" ? [5, 15, 25] : [8, 23, 32];
    const [ab, ac] = sx === "M" ? ["6 a 14%", "16 a 24%"] : ["9 a 22%", "24 a 31%"];
    const sit = f <= lo ? "Risco de doenças associadas à desnutrição" : Math.round(f) < avg ? "Abaixo da média" : Math.round(f) === avg ? "Média" : f < hi ? "Acima da média" : "Risco de doenças associadas à obesidade";
    rows.push({ key: "pmg", label: "% de gordura", value: f, unit: "%", dec: 1, reference: `Média ${avg}% (abaixo da média ${ab}; acima ${ac})`,
      situation: sit, tone: f <= lo || f >= hi ? "risco" : Math.round(f) > avg ? "atencao" : "adequado", source: "Lohman TG. Advances in body composition assessment. Human Kinetics; 1992." });
  }
  if (i.waistCm && sx) {
    const w = i.waistCm; const [a, b] = sx === "M" ? [94, 102] : [80, 88];
    rows.push({ key: "cintura", label: "Circunferência da cintura", value: w, unit: "cm", dec: 1, reference: `abaixo de ${a} cm`,
      situation: w < a ? "Sem risco aumentado" : w < b ? "Risco aumentado" : "Risco muito aumentado", tone: w < a ? "adequado" : w < b ? "atencao" : "risco", source: "OMS. Obesity: preventing and managing the global epidemic. 1998." });
  }
  const rcq = waistHipRatio(i.waistCm, i.hipCm);
  if (rcq && sx) {
    const cut = sx === "M" ? 0.9 : 0.85;
    rows.push({ key: "rcq", label: "Razão cintura/quadril", value: rcq, unit: "", dec: 2, reference: `abaixo de ${String(cut).replace(".", ",")}`,
      situation: rcq < cut ? "Sem risco aumentado" : "Risco cardiometabólico aumentado", tone: rcq < cut ? "adequado" : "risco", source: "OMS. Waist circumference and waist-hip ratio: report of a WHO expert consultation. 2008." });
  }
  const arm = armAreas(i.armCm, i.tricepsMm, sx);
  if (arm) {
    rows.push({ key: "amb", label: arm.ambCorrected != null ? "Área muscular do braço (corrigida)" : "Área muscular do braço", value: arm.ambCorrected ?? arm.amb, unit: "cm²", dec: 1, reference: "percentil 15 a 85 (Frisancho, por idade)", situation: "Comparar com a tabela de percentis", tone: "info", source: "Frisancho AR. Am J Clin Nutr. 1981;34(11):2540-5. Correção: Heymsfield SB et al. Am J Clin Nutr. 1982;36(4):680-90." });
    rows.push({ key: "agb", label: "Área de gordura do braço", value: arm.agb, unit: "cm²", dec: 1, reference: "percentil 15 a 85 (Frisancho, por idade)", situation: "Comparar com a tabela de percentis", tone: "info", source: "Frisancho AR. Am J Clin Nutr. 1981;34(11):2540-5." });
  }
  if (old && i.calfCm) {
    rows.push({ key: "panturrilha", label: "Panturrilha (idoso)", value: i.calfCm, unit: "cm", dec: 1, reference: "31 cm ou mais",
      situation: i.calfCm >= 31 ? "Adequada" : "Indica perda de massa muscular", tone: i.calfCm >= 31 ? "adequado" : "risco", source: "OMS. Physical status: the use and interpretation of anthropometry. 1995." });
  }
  const mme = leeMuscleMass({ sex: sx, ageYears: i.ageYears, heightCm: i.heightCm ?? null, armCm: i.armCm, tricepsMm: i.tricepsMm, thighCm: i.thighCm, thighMm: i.thighMm, calfCm: i.calfCm, calfMm: i.calfMm });
  if (mme && i.heightCm) {
    const idx = mme / (i.heightCm / 100) ** 2;
    // Janssen 2004: índice de músculo esquelético (kg/m²); risco alto ≤ 8,50 (H) / 5,75 (M), moderado ≤ 10,75 / 6,75
    const [high, mod] = sx === "M" ? [8.5, 10.75] : [5.75, 6.75];
    const br = (x: number) => x.toFixed(2).replace(".", ",");
    rows.push({ key: "mme", label: "Massa muscular esquelética (Lee)", value: mme, unit: "kg", dec: 1, reference: `índice acima de ${br(mod)} kg/m² (atual: ${br(idx)})`,
      situation: idx <= high ? "Sarcopenia: risco alto" : idx <= mod ? "Sarcopenia: risco moderado" : "Adequada", tone: idx <= high ? "risco" : idx <= mod ? "atencao" : "adequado", source: `${LEE_SOURCE} Pontos de corte: Janssen I et al. Am J Epidemiol. 2004;159(4):413-21.` });
  }
  return rows;
}
