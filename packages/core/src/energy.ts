/**
 * Gasto energético: catálogo versionado de fórmulas (TMB e GET), níveis de atividade,
 * atividades físicas (MET) e fator de injúria. Referências em docs/calculos.md.
 *
 * Para incluir uma fórmula nova: adicione um objeto a FORMULAS com id+versão novos.
 * Nunca mude os coeficientes de uma versão publicada: crie a versão 2 (metas antigas
 * guardam formulaId+formulaVersion e precisam continuar reproduzíveis).
 */
export type Sex = "M" | "F";
export interface EnergyParams {
  sex: Sex;
  ageYears: number;
  weightKg: number;
  heightCm: number;
  fatFreeMassKg?: number | null;
}

// ───── Níveis de atividade ─────
export type ActivityLevelId = "sedentario" | "pouca" | "moderada" | "intensa" | "muito_intensa";
/** Categoria de atividade física das equações EER (IOM/National Academies 2023). */
export type EerCategory = "inactive" | "low_active" | "active" | "very_active";

export interface ActivityLevel {
  id: ActivityLevelId;
  label: string;
  factor: number;
  description: string;
  eerCategory: EerCategory;
}

/** Fatores de atividade clássicos (multiplicam a TMB). Descrições: orientação prática, editável. */
export const ACTIVITY_LEVELS: ActivityLevel[] = [
  { id: "sedentario", label: "Sedentário", factor: 1.2, eerCategory: "inactive", description: "Rotina sentada (trabalho de escritório, estudo, dirigir), sem exercício planejado." },
  { id: "pouca", label: "Pouca", factor: 1.375, eerCategory: "low_active", description: "Exercício leve 1 a 3 vezes por semana, como caminhadas a cerca de 6 km/h, além da rotina sedentária." },
  { id: "moderada", label: "Moderada", factor: 1.55, eerCategory: "active", description: "Exercício moderado 3 a 5 vezes por semana: musculação, ginástica, corrida leve, natação ou tênis." },
  { id: "intensa", label: "Intensa", factor: 1.725, eerCategory: "very_active", description: "Treino intenso 6 a 7 vezes por semana: ciclismo moderado, corrida, pular corda, esportes coletivos." },
  { id: "muito_intensa", label: "Muito intensa", factor: 1.9, eerCategory: "very_active", description: "Atletas em dois treinos por dia ou trabalho físico pesado somado a treino diário." },
];
export const findActivityLevel = (id: string) => ACTIVITY_LEVELS.find((a) => a.id === id);

// ───── Atividades físicas (MET) ─────
/**
 * Valores de MET do Compêndio de Atividades Físicas (Ainsworth BE et al. Med Sci Sports Exerc.
 * 2011;43(8):1575-81; atualização para adultos: Herrmann SD et al. J Sport Health Sci. 2024).
 */
export const PHYSICAL_ACTIVITIES = [
  { id: "musculacao_moderada", label: "Musculação (esforço moderado)", met: 3.5 },
  { id: "musculacao_vigorosa", label: "Musculação (esforço vigoroso)", met: 6.0 },
  { id: "crossfit", label: "Treino funcional / circuito vigoroso", met: 8.0 },
  { id: "caminhada_5", label: "Caminhada 5 km/h", met: 3.5 },
  { id: "caminhada_6", label: "Caminhada rápida 6,4 km/h", met: 5.0 },
  { id: "corrida_8", label: "Corrida 8 km/h", met: 8.3 },
  { id: "corrida_10", label: "Corrida 10 km/h", met: 9.8 },
  { id: "corrida_12", label: "Corrida 12 km/h", met: 11.8 },
  { id: "bike_moderada", label: "Ciclismo 19–22 km/h", met: 8.0 },
  { id: "bike_ergometrica", label: "Bicicleta ergométrica moderada", met: 6.8 },
  { id: "natacao", label: "Natação (crawl moderado)", met: 8.3 },
  { id: "futebol", label: "Futebol (recreativo)", met: 7.0 },
  { id: "tenis", label: "Tênis (simples)", met: 8.0 },
  { id: "pular_corda", label: "Pular corda (moderado)", met: 11.8 },
  { id: "luta", label: "Artes marciais / jiu-jítsu", met: 10.3 },
  { id: "danca", label: "Dança aeróbica", met: 7.3 },
  { id: "yoga", label: "Yoga / pilates", met: 3.0 },
] as const;

export interface ActivityEntry {
  activityId?: string;
  label?: string;
  met: number;
  minutesPerSession: number;
  sessionsPerWeek: number;
}

/**
 * Energia média diária de uma atividade, ACIMA do repouso: (MET − 1) × peso × horas/semana ÷ 7.
 * Usa MET líquido (− 1) para não contar duas vezes o gasto de repouso já incluído na TMB.
 */
export function activityKcalPerDay(a: ActivityEntry, weightKg: number): number {
  const hoursPerWeek = (a.minutesPerSession / 60) * a.sessionsPerWeek;
  return Math.max(0, a.met - 1) * weightKg * hoursPerWeek / 7;
}

// ───── Fator de injúria ─────
/** Fatores de injúria (estresse) de Long CL et al. JPEN. 1979;3(6):452-6. */
export const INJURY_FACTORS = [
  { id: "nenhum", label: "Sem injúria", factor: 1.0 },
  { id: "cirurgia_pequena", label: "Cirurgia pequena", factor: 1.1 },
  { id: "cirurgia_grande", label: "Cirurgia grande / fratura", factor: 1.2 },
  { id: "infeccao", label: "Infecção moderada", factor: 1.3 },
  { id: "trauma", label: "Trauma múltiplo", factor: 1.4 },
  { id: "sepse", label: "Sepse", factor: 1.6 },
  { id: "queimadura", label: "Queimadura extensa", factor: 2.0 },
] as const;

// ───── Fórmulas ─────
export interface FormulaDef {
  id: string;
  version: number;
  name: string;
  /** TMB: calcula a taxa metabólica basal/repouso e multiplica pelo fator de atividade.
   *  GET: a equação já devolve o gasto total (usa a categoria de atividade, sem multiplicar). */
  kind: "TMB" | "GET";
  source: string;
  population: string;
  params: (keyof EnergyParams)[];
  units: string;
  /** Faixa de idade validada, quando a equação define uma. */
  ageRange?: [number, number];
  /** Fórmulas antigas continuam calculáveis, mas não aparecem na lista. */
  hidden?: boolean;
  compute: (p: EnergyParams, eer?: EerCategory) => number;
}

const MJ = 239; // kcal por MJ, como nos quadros originais de Schofield e Henry & Rees

/** Schofield (1985), peso (kg) → kcal/dia, por faixa etária. */
const SCHOFIELD: Record<Sex, [number, number, number, number][]> = {
  // [idade mínima, idade máxima (exclusiva), coeficiente do peso, constante]
  M: [[0, 3, 59.512, -30.4], [3, 10, 22.706, 504.3], [10, 18, 17.686, 658.2], [18, 30, 15.057, 692.2], [30, 60, 11.472, 873.1], [60, 200, 11.711, 587.7]],
  F: [[0, 3, 58.317, -31.1], [3, 10, 20.315, 485.9], [10, 18, 13.384, 692.6], [18, 30, 14.818, 486.6], [30, 60, 8.126, 845.6], [60, 200, 9.082, 658.5]],
};
/** Henry & Rees (1991), peso (kg) → MJ/dia, por faixa etária (populações tropicais). */
const HENRY_REES: Record<Sex, [number, number, number, number][]> = {
  M: [[10, 18, 0.084, 2.122], [18, 30, 0.056, 2.8], [30, 60, 0.046, 3.16]],
  F: [[10, 18, 0.047, 2.951], [18, 30, 0.048, 2.562], [30, 60, 0.048, 2.448]],
};
function band<T extends [number, number, number, number]>(rows: T[], age: number): T {
  return rows.find(([a, b]) => age >= a && age < b) ?? (age < rows[0][0] ? rows[0] : rows[rows.length - 1]);
}

/** EER adultos ≥ 19 anos (National Academies 2023): [constante, idade, altura cm, peso kg]. */
const EER_2023: Record<Sex, Record<EerCategory, [number, number, number, number]>> = {
  M: { inactive: [753.07, -10.83, 6.5, 14.1], low_active: [581.47, -10.83, 8.3, 14.94], active: [1004.82, -10.83, 6.52, 15.91], very_active: [-517.88, -10.83, 15.61, 19.11] },
  F: { inactive: [584.9, -7.01, 5.72, 11.71], low_active: [575.77, -7.01, 6.6, 12.14], active: [710.25, -7.01, 6.54, 12.34], very_active: [511.83, -7.01, 9.07, 12.56] },
};

export const FORMULAS: FormulaDef[] = [
  {
    id: "harris_benedict_1919", version: 1, name: "Harris & Benedict (1919)", kind: "TMB",
    source: "Harris JA, Benedict FG. A biometric study of basal metabolism in man. Carnegie Institution of Washington; 1919. Publ. 279.",
    population: "Adultos saudáveis (amostra norte-americana do início do século XX); tende a superestimar",
    params: ["sex", "ageYears", "weightKg", "heightCm"], units: "peso kg, altura cm, idade anos → kcal/dia",
    compute: (p) => p.sex === "M"
      ? 66.473 + 13.7516 * p.weightKg + 5.0033 * p.heightCm - 6.755 * p.ageYears
      : 655.0955 + 9.5634 * p.weightKg + 1.8496 * p.heightCm - 4.6756 * p.ageYears,
  },
  {
    id: "henry_rees_1991", version: 1, name: "Henry & Rees (1991)", kind: "TMB",
    source: "Henry CJK, Rees DG. New predictive equations for the estimation of basal metabolic rate in tropical peoples. Eur J Clin Nutr. 1991;45(4):177-85.",
    population: "Populações de clima tropical, 10 a 60 anos; equação por faixa etária a partir do peso",
    params: ["sex", "ageYears", "weightKg"], units: "peso kg → MJ/dia × 239 = kcal/dia", ageRange: [10, 60],
    compute: (p) => { const [, , a, b] = band(HENRY_REES[p.sex], p.ageYears); return (a * p.weightKg + b) * MJ; },
  },
  {
    id: "schofield_1985", version: 1, name: "Schofield (1985)", kind: "TMB",
    source: "Schofield WN. Predicting basal metabolic rate, new standards and review of previous work. Hum Nutr Clin Nutr. 1985;39 Suppl 1:5-41. Adotada por FAO/OMS/UNU (1985).",
    population: "Todas as idades (equação por faixa etária a partir do peso); base das recomendações FAO/OMS",
    params: ["sex", "ageYears", "weightKg"], units: "peso kg → kcal/dia",
    compute: (p) => { const [, , a, b] = band(SCHOFIELD[p.sex], p.ageYears); return a * p.weightKg + b; },
  },
  {
    id: "mifflin_st_jeor", version: 1, name: "Mifflin-St Jeor (1990)", kind: "TMB",
    source: "Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241-7.",
    population: "Adultos saudáveis 19–78 anos, eutróficos e com obesidade",
    params: ["sex", "ageYears", "weightKg", "heightCm"], units: "peso kg, altura cm, idade anos → kcal/dia", ageRange: [19, 78],
    compute: (p) => 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears + (p.sex === "M" ? 5 : -161),
  },
  {
    id: "tinsley_2019_ffm", version: 1, name: "Tinsley (MLG) (2018)", kind: "TMB",
    source: "Tinsley GM, Graybeal AJ, Moore ML. Resting metabolic rate in muscular physique athletes: validity of existing methods and development of new prediction equations. Appl Physiol Nutr Metab. 2019;44(4):397-406 (online 2018).",
    population: "Atletas de fisiculturismo e praticantes de treino resistido; usa a massa livre de gordura (MLG)",
    params: ["fatFreeMassKg"], units: "massa livre de gordura kg → kcal/dia",
    compute: (p) => 25.9 * (p.fatFreeMassKg ?? NaN) + 284,
  },
  {
    id: "tinsley_2019_weight", version: 1, name: "Tinsley (P) (2018)", kind: "TMB",
    source: "Tinsley GM, Graybeal AJ, Moore ML. Appl Physiol Nutr Metab. 2019;44(4):397-406 (online 2018).",
    population: "Atletas de fisiculturismo e praticantes de treino resistido; usa o peso corporal (P)",
    params: ["weightKg"], units: "peso kg → kcal/dia",
    compute: (p) => 24.8 * p.weightKg + 10,
  },
  {
    id: "eer_iom_2023", version: 1, name: "EER/IOM (2023)", kind: "GET",
    source: "National Academies of Sciences, Engineering, and Medicine. Dietary Reference Intakes for Energy. Washington (DC): National Academies Press; 2023.",
    population: "Adultos ≥ 19 anos com peso saudável, sobrepeso ou obesidade; já devolve o gasto total pela categoria de atividade",
    params: ["sex", "ageYears", "weightKg", "heightCm"], units: "idade anos, altura cm, peso kg → kcal/dia (gasto total)", ageRange: [19, 120],
    compute: (p, cat = "inactive") => { const [c, a, h, w] = EER_2023[p.sex][cat]; return c + a * p.ageYears + h * p.heightCm + w * p.weightKg; },
  },
  {
    id: "harris_benedict_roza_1984", version: 1, name: "Harris & Benedict revisada (Roza & Shizgal, 1984)", kind: "TMB", hidden: true,
    source: "Roza AM, Shizgal HM. Am J Clin Nutr. 1984;40(1):168-82.", population: "Adultos saudáveis",
    params: ["sex", "ageYears", "weightKg", "heightCm"], units: "peso kg, altura cm, idade anos → kcal/dia",
    compute: (p) => p.sex === "M"
      ? 88.362 + 13.397 * p.weightKg + 4.799 * p.heightCm - 5.677 * p.ageYears
      : 447.593 + 9.247 * p.weightKg + 3.098 * p.heightCm - 4.33 * p.ageYears,
  },
  {
    // Voltou para a lista a pedido do Jorge (16/12)
    id: "cunningham_1980", version: 1, name: "Cunningham (1980)", kind: "TMB",
    source: "Cunningham JJ. A reanalysis of the factors influencing basal metabolic rate in normal adults. Am J Clin Nutr. 1980;33(11):2372-4.", population: "Adultos; muito usada em atletas por depender da massa livre de gordura (MLG)",
    params: ["fatFreeMassKg"], units: "massa livre de gordura kg → kcal/dia",
    compute: (p) => 500 + 22 * (p.fatFreeMassKg ?? NaN),
  },
];

export function findFormula(id: string, version?: number): FormulaDef | undefined {
  return FORMULAS.filter((f) => f.id === id && (version === undefined || f.version === version)).sort((a, b) => b.version - a.version)[0];
}

/** Registro guardado com a meta: dados usados, TMB, GET e meta final. */
export interface EnergyCalculation {
  method: "manual" | "formula";
  formulaId?: string | null;
  formulaVersion?: number | null;
  params?: EnergyParams | null;
  bmrKcal?: number | null; // TMB (nulo nas equações que já dão o gasto total)
  activityLevel?: ActivityLevelId | null;
  activityFactor?: number | null;
  activities?: (ActivityEntry & { kcalPerDay: number })[];
  activitiesKcal?: number | null;
  injuryFactor?: number | null;
  teeKcal?: number | null; // GET
  adjustmentKcal?: number | null; // déficit/superávit
  targetKcal: number; // meta final prescrita
  warnings?: string[];
  /** Cálculo manual: valor direto, regra de bolso (kcal/kg) ou gramas por quilo de cada macro */
  manual?: ManualEnergy | null;
  /** Gestante: adicional energético do trimestre (já somado ao GET) */
  pregnancy?: (Pregnancy & { kcal: number }) | null;
  /** formulaId "media": resultado de cada fórmula comparada (TMB/GET já com atividade, injúria e gestação) */
  average?: { formulaId: string; name: string; bmrKcal: number | null; teeKcal: number }[] | null;
}

// ───── Gestante (pedido do Jorge, 16/12) ─────
export type PregnancyReference = "iom_2005" | "fao_2004";
export interface Pregnancy { trimester: 1 | 2 | 3; reference: PregnancyReference }
export const PREGNANCY_REFERENCES: { id: PregnancyReference; name: string; kcal: [number, number, number]; source: string }[] = [
  { id: "iom_2005", name: "IOM (2005): +0 / +340 / +452 kcal", kcal: [0, 340, 452],
    source: "Institute of Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. Washington (DC): National Academies Press; 2005. EER da gestante = EER da não gestante + adicional do trimestre." },
  { id: "fao_2004", name: "FAO/OMS/UNU (2004): +85 / +285 / +475 kcal", kcal: [85, 285, 475],
    source: "FAO/WHO/UNU. Human energy requirements. Report of a Joint FAO/WHO/UNU Expert Consultation. Rome; 2004 (FAO Food and Nutrition Technical Report Series 1)." },
];
export function pregnancyKcal(p: Pregnancy): number {
  const ref = PREGNANCY_REFERENCES.find((r) => r.id === p.reference) ?? PREGNANCY_REFERENCES[0];
  return ref.kcal[Math.min(3, Math.max(1, p.trimester)) - 1];
}
export type ManualEnergy =
  | { mode: "kcal" }
  | { mode: "regra_bolso"; kcalPerKg: number; weightKg: number }
  | { mode: "g_kg"; proteinGPerKg: number; carbohydrateGPerKg: number; lipidsGPerKg: number; weightKg: number };

export interface EnergyOptions {
  activityLevel?: ActivityLevelId;
  /** Fator manual; se ausente, usa o do nível de atividade. */
  activityFactor?: number;
  injuryFactor?: number;
  activities?: ActivityEntry[];
  adjustmentKcal?: number;
  /** Gestante: soma o adicional do trimestre ao GET (use o peso pré-gestacional) */
  pregnancy?: Pregnancy | null;
}

/**
 * GET = TMB × fator de atividade × fator de injúria + atividades físicas (MET).
 * Para EER (2023), o GET sai direto da equação da categoria de atividade; o fator de injúria
 * e as atividades extras também se aplicam.
 */
export function calculateEnergy(formulaId: string, params: EnergyParams, opts: EnergyOptions | number, legacyAdjustment = 0): EnergyCalculation {
  const o: EnergyOptions = typeof opts === "number" ? { activityFactor: opts, adjustmentKcal: legacyAdjustment } : opts;
  const f = findFormula(formulaId);
  if (!f) throw new Error(`Fórmula desconhecida: ${formulaId}`);
  const missing = f.params.filter((k) => params[k] === undefined || params[k] === null || Number.isNaN(params[k]));
  const PARAM_PT: Record<string, string> = { fatFreeMassKg: "massa livre de gordura", weightKg: "peso", heightCm: "altura", ageYears: "idade", sex: "sexo" };
  if (missing.length) throw new Error(`Faltam dados para ${f.name}: ${missing.map((k) => PARAM_PT[k] ?? k).join(", ")}`);
  const level = o.activityLevel ? findActivityLevel(o.activityLevel) : undefined;
  const factor = o.activityFactor ?? level?.factor ?? 1;
  const injury = o.injuryFactor ?? 1;
  const warnings: string[] = [];
  if (f.ageRange && (params.ageYears < f.ageRange[0] || params.ageYears > f.ageRange[1])) {
    warnings.push(`Idade fora da faixa validada da equação (${f.ageRange[0]}–${f.ageRange[1]} anos)`);
  }
  const activities = (o.activities ?? []).map((a) => ({ ...a, kcalPerDay: activityKcalPerDay(a, params.weightKg) }));
  const activitiesKcal = activities.reduce((s, a) => s + a.kcalPerDay, 0);
  let bmr: number | null;
  let tee: number;
  if (f.kind === "GET") {
    const cat = level?.eerCategory ?? eerCategoryForFactor(factor);
    bmr = null;
    tee = f.compute(params, cat) * injury + activitiesKcal;
  } else {
    bmr = f.compute(params);
    tee = bmr * factor * injury + activitiesKcal;
  }
  const preg = o.pregnancy && params.sex === "F" ? { ...o.pregnancy, kcal: pregnancyKcal(o.pregnancy) } : null;
  if (preg) tee += preg.kcal;
  const adjustment = o.adjustmentKcal ?? 0;
  return {
    method: "formula", formulaId: f.id, formulaVersion: f.version, params, bmrKcal: bmr,
    activityLevel: level?.id ?? null, activityFactor: f.kind === "GET" ? null : factor,
    activities, activitiesKcal, injuryFactor: injury, teeKcal: tee, adjustmentKcal: adjustment,
    targetKcal: tee + adjustment, warnings, pregnancy: preg,
  };
}

/** Compara várias fórmulas com os mesmos dados e usa a média (pedido do Jorge, 16/12). Fórmulas sem dados suficientes ficam de fora. */
export const AVERAGE_ID = "media";
export function calculateEnergyAverage(formulaIds: string[], params: EnergyParams, opts: EnergyOptions): EnergyCalculation & { skipped: { formulaId: string; error: string }[] } {
  const ok: EnergyCalculation[] = []; const skipped: { formulaId: string; error: string }[] = [];
  for (const id of [...new Set(formulaIds)]) {
    try { ok.push(calculateEnergy(id, params, { ...opts, adjustmentKcal: 0 })); } catch (e) { skipped.push({ formulaId: id, error: (e as Error).message }); }
  }
  if (!ok.length) throw new Error(skipped[0]?.error ?? "Escolha ao menos uma fórmula para a média");
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const bmrs = ok.map((x) => x.bmrKcal).filter((x): x is number => typeof x === "number");
  const tee = mean(ok.map((x) => x.teeKcal ?? 0));
  const adjustment = opts.adjustmentKcal ?? 0;
  return {
    method: "formula", formulaId: AVERAGE_ID, formulaVersion: 1, params, bmrKcal: bmrs.length ? mean(bmrs) : null,
    activityLevel: ok[0].activityLevel ?? null, activityFactor: ok.find((x) => x.activityFactor != null)?.activityFactor ?? null,
    activities: ok[0].activities, activitiesKcal: ok[0].activitiesKcal, injuryFactor: ok[0].injuryFactor, teeKcal: tee,
    adjustmentKcal: adjustment, targetKcal: tee + adjustment, pregnancy: ok[0].pregnancy ?? null,
    warnings: [...new Set(ok.flatMap((x) => (x.warnings ?? []).map((w) => `${findFormula(x.formulaId ?? "")?.name}: ${w}`)))],
    average: ok.map((x) => ({ formulaId: x.formulaId!, name: findFormula(x.formulaId!)?.name ?? x.formulaId!, bmrKcal: x.bmrKcal ?? null, teeKcal: x.teeKcal ?? 0 })),
    skipped,
  };
}
/** Nome do cálculo para telas e resumo (fórmula, média de fórmulas ou manual). */
export function energyFormulaLabel(e: Pick<EnergyCalculation, "method" | "formulaId" | "average" | "pregnancy" | "manual">): string {
  if (e.method === "manual") return manualEnergyLabel(e);
  const base = e.formulaId === AVERAGE_ID ? `Média de ${e.average?.length ?? 0} fórmulas (${(e.average ?? []).map((x) => x.name).join(", ")})` : findFormula(e.formulaId ?? "")?.name ?? e.formulaId ?? "";
  return e.pregnancy ? `${base} · gestante ${e.pregnancy.trimester}º trimestre (+${Math.round(e.pregnancy.kcal)} kcal)` : base;
}

/** Faixas de PAL das equações EER 2023 para adultos. */
export function eerCategoryForFactor(pal: number): EerCategory {
  if (pal < 1.53) return "inactive";
  if (pal < 1.68) return "low_active";
  if (pal < 1.85) return "active";
  return "very_active";
}

export function manualEnergy(targetKcal: number, manual?: ManualEnergy | null): EnergyCalculation {
  if (manual?.mode === "regra_bolso") {
    const kcal = manual.kcalPerKg * manual.weightKg;
    if (!(kcal > 0)) throw new Error("Informe o peso e as kcal por quilo");
    return { method: "manual", targetKcal: kcal, manual };
  }
  if (manual?.mode === "g_kg") {
    const kcal = (manual.proteinGPerKg * 4 + manual.carbohydrateGPerKg * 4 + manual.lipidsGPerKg * 9) * manual.weightKg;
    if (!(kcal > 0)) throw new Error("Informe o peso e as gramas por quilo");
    return { method: "manual", targetKcal: kcal, manual };
  }
  return { method: "manual", targetKcal, manual: manual ? { mode: "kcal" } : null };
}
/** Como a meta manual foi calculada, para mostrar nas telas e no resumo. */
export function manualEnergyLabel(e: Pick<EnergyCalculation, "manual">): string {
  const m = e.manual;
  const n = (v: number, d = 1) => v.toLocaleString("pt-BR", { maximumFractionDigits: d });
  if (m?.mode === "regra_bolso") return `Regra de bolso (${n(m.kcalPerKg)} kcal/kg)`;
  if (m?.mode === "g_kg") return `Gramas por quilo (P ${n(m.proteinGPerKg)} · C ${n(m.carbohydrateGPerKg)} · G ${n(m.lipidsGPerKg)} g/kg)`;
  return "Cálculo manual";
}
