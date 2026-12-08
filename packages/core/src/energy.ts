/**
 * Catálogo versionado de fórmulas de gasto energético.
 * O nutricionista ainda vai informar as favoritas por público: marque-as em
 * `favorite` na configuração do profissional (tabela nutritionist_settings) — não aqui.
 * Para incluir uma fórmula nova: adicione um objeto a FORMULAS com id+versão novos.
 */
export type Sex = "M" | "F";
export interface EnergyParams {
  sex: Sex;
  ageYears: number;
  weightKg: number;
  heightCm: number;
  fatFreeMassKg?: number | null;
}

export interface FormulaDef {
  id: string;
  version: number;
  name: string;
  kind: "TMB"; // gasto basal/repouso
  source: string;
  population: string;
  params: (keyof EnergyParams)[];
  units: string;
  compute: (p: EnergyParams) => number;
}

export const FORMULAS: FormulaDef[] = [
  {
    id: "mifflin_st_jeor",
    version: 1,
    name: "Mifflin-St Jeor (1990)",
    kind: "TMB",
    source: "Mifflin MD et al. Am J Clin Nutr. 1990;51(2):241-7.",
    population: "Adultos saudáveis 19–78 anos, eutróficos e com obesidade",
    params: ["sex", "ageYears", "weightKg", "heightCm"],
    units: "peso kg, altura cm, idade anos → kcal/dia",
    compute: (p) => 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears + (p.sex === "M" ? 5 : -161),
  },
  {
    id: "harris_benedict_1919",
    version: 1,
    name: "Harris-Benedict (1919)",
    kind: "TMB",
    source: "Harris JA, Benedict FG. Proc Natl Acad Sci USA. 1918;4(12):370-3.",
    population: "Adultos saudáveis",
    params: ["sex", "ageYears", "weightKg", "heightCm"],
    units: "peso kg, altura cm, idade anos → kcal/dia",
    compute: (p) =>
      p.sex === "M"
        ? 66.473 + 13.7516 * p.weightKg + 5.0033 * p.heightCm - 6.755 * p.ageYears
        : 655.0955 + 9.5634 * p.weightKg + 1.8496 * p.heightCm - 4.6756 * p.ageYears,
  },
  {
    id: "harris_benedict_roza_1984",
    version: 1,
    name: "Harris-Benedict revisada (Roza & Shizgal, 1984)",
    kind: "TMB",
    source: "Roza AM, Shizgal HM. Am J Clin Nutr. 1984;40(1):168-82.",
    population: "Adultos saudáveis",
    params: ["sex", "ageYears", "weightKg", "heightCm"],
    units: "peso kg, altura cm, idade anos → kcal/dia",
    compute: (p) =>
      p.sex === "M"
        ? 88.362 + 13.397 * p.weightKg + 4.799 * p.heightCm - 5.677 * p.ageYears
        : 447.593 + 9.247 * p.weightKg + 3.098 * p.heightCm - 4.33 * p.ageYears,
  },
  {
    id: "cunningham_1980",
    version: 1,
    name: "Cunningham (1980)",
    kind: "TMB",
    source: "Cunningham JJ. Am J Clin Nutr. 1980;33(11):2372-4.",
    population: "Adultos; usada em atletas por depender da massa livre de gordura",
    params: ["fatFreeMassKg"],
    units: "massa livre de gordura kg → kcal/dia",
    compute: (p) => 500 + 22 * (p.fatFreeMassKg ?? NaN),
  },
  {
    id: "tinsley_2019_ffm",
    version: 1,
    name: "Tinsley et al. (2019) — massa livre de gordura",
    kind: "TMB",
    source: "Tinsley GM et al. Eur J Clin Nutr. 2019;73(3):341-9.",
    population: "Atletas fisiculturistas e praticantes de treino resistido",
    params: ["fatFreeMassKg"],
    units: "massa livre de gordura kg → kcal/dia",
    compute: (p) => 25.9 * (p.fatFreeMassKg ?? NaN) + 284,
  },
  {
    id: "tinsley_2019_weight",
    version: 1,
    name: "Tinsley et al. (2019) — peso corporal",
    kind: "TMB",
    source: "Tinsley GM et al. Eur J Clin Nutr. 2019;73(3):341-9.",
    population: "Atletas fisiculturistas e praticantes de treino resistido",
    params: ["weightKg"],
    units: "peso kg → kcal/dia",
    compute: (p) => 24.8 * p.weightKg + 10,
  },
];

export function findFormula(id: string, version?: number): FormulaDef | undefined {
  return FORMULAS.filter((f) => f.id === id && (version === undefined || f.version === version)).sort(
    (a, b) => b.version - a.version,
  )[0];
}

/** Registro guardado com a consulta: dados usados, TMB, GET e meta final. */
export interface EnergyCalculation {
  method: "manual" | "formula";
  formulaId?: string | null;
  formulaVersion?: number | null;
  params?: EnergyParams | null;
  bmrKcal?: number | null; // gasto basal
  activityFactor?: number | null;
  teeKcal?: number | null; // gasto energético total
  adjustmentKcal?: number | null; // déficit/superávit
  targetKcal: number; // meta final prescrita
}

export function calculateEnergy(
  formulaId: string,
  params: EnergyParams,
  activityFactor: number,
  adjustmentKcal = 0,
): EnergyCalculation {
  const f = findFormula(formulaId);
  if (!f) throw new Error(`Fórmula desconhecida: ${formulaId}`);
  const missing = f.params.filter((k) => params[k] === undefined || params[k] === null);
  if (missing.length) throw new Error(`Faltam dados para ${f.name}: ${missing.join(", ")}`);
  const bmr = f.compute(params);
  const tee = bmr * activityFactor;
  return {
    method: "formula",
    formulaId: f.id,
    formulaVersion: f.version,
    params,
    bmrKcal: bmr,
    activityFactor,
    teeKcal: tee,
    adjustmentKcal,
    targetKcal: tee + adjustmentKcal,
  };
}

export function manualEnergy(targetKcal: number): EnergyCalculation {
  return { method: "manual", targetKcal };
}
