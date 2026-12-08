/**
 * Nutrientes e soma com distinção entre "desconhecido", "traço" e "zero".
 *
 * - number          → valor conhecido (0 é zero de verdade)
 * - { trace: true } → "Tr" na tabela (presente em quantidade não mensurável; soma como 0, mas sinaliza)
 * - null            → valor não publicado/desconhecido (não soma; torna o total "incompleto")
 */
export type NutrientValue = number | { trace: true } | null;

export const NUTRIENTS = {
  energy_kcal: { label: "Energia", unit: "kcal", short: "kcal" },
  protein_g: { label: "Proteínas", unit: "g", short: "PTN" },
  carbohydrate_g: { label: "Carboidratos", unit: "g", short: "CHO" },
  lipids_g: { label: "Lipídios", unit: "g", short: "LIP" },
  dietary_fiber_g: { label: "Fibra alimentar", unit: "g", short: "Fibra" },
  sodium_mg: { label: "Sódio", unit: "mg", short: "Na" },
  calcium_mg: { label: "Cálcio", unit: "mg", short: "Ca" },
  iron_mg: { label: "Ferro", unit: "mg", short: "Fe" },
  potassium_mg: { label: "Potássio", unit: "mg", short: "K" },
  magnesium_mg: { label: "Magnésio", unit: "mg", short: "Mg" },
  zinc_mg: { label: "Zinco", unit: "mg", short: "Zn" },
  vitamin_c_mg: { label: "Vitamina C", unit: "mg", short: "Vit C" },
  cholesterol_mg: { label: "Colesterol", unit: "mg", short: "Col" },
  saturated_g: { label: "Gordura saturada", unit: "g", short: "Sat" },
  sugars_g: { label: "Açúcares", unit: "g", short: "Açúc" },
} as const;

export type NutrientKey = keyof typeof NUTRIENTS;
export const NUTRIENT_KEYS = Object.keys(NUTRIENTS) as NutrientKey[];
export const MACRO_KEYS = ["protein_g", "carbohydrate_g", "lipids_g"] as const;
export type MacroKey = (typeof MACRO_KEYS)[number];

/** Nutrientes por base (normalmente 100 g ou 100 ml). Chaves ausentes = desconhecido. */
export type NutrientProfile = Partial<Record<NutrientKey, NutrientValue>>;

/** Quantidade agregada de um nutriente. */
export interface Amount {
  /** Soma dos valores conhecidos (null se nenhuma parcela é conhecida). */
  value: number | null;
  /** true se todas as parcelas eram conhecidas (traço conta como conhecido). */
  complete: boolean;
  /** true se alguma parcela era "traço". */
  trace: boolean;
}

export type Totals = Record<NutrientKey, Amount>;

export const ZERO_AMOUNT: Amount = { value: 0, complete: true, trace: false };

export function emptyTotals(): Totals {
  const t = {} as Totals;
  for (const k of NUTRIENT_KEYS) t[k] = { ...ZERO_AMOUNT };
  return t;
}

export function isTrace(v: NutrientValue | undefined): v is { trace: true } {
  return typeof v === "object" && v !== null && "trace" in v;
}

/** Converte o valor por base em Amount para um fator (gramas/base). */
export function scaleValue(v: NutrientValue | undefined, factor: number): Amount {
  if (v === null || v === undefined) return { value: null, complete: false, trace: false };
  if (isTrace(v)) return { value: 0, complete: true, trace: true };
  return { value: v * factor, complete: true, trace: false };
}

export function addAmount(a: Amount, b: Amount): Amount {
  const value = a.value === null && b.value === null ? null : (a.value ?? 0) + (b.value ?? 0);
  return { value, complete: a.complete && b.complete, trace: a.trace || b.trace };
}

/** Soma de uma lista vazia é zero completo (não há nada a somar). */
export function sumTotals(list: Totals[]): Totals {
  if (!list.length) return emptyTotals();
  const out = {} as Totals;
  for (const k of NUTRIENT_KEYS) out[k] = { ...list[0][k] };
  for (const t of list.slice(1)) for (const k of NUTRIENT_KEYS) out[k] = addAmount(out[k], t[k]);
  return out;
}

export function subtractTotals(a: Totals, b: Totals): Totals {
  const out = emptyTotals();
  for (const k of NUTRIENT_KEYS) {
    const av = a[k], bv = b[k];
    out[k] = {
      value: av.value === null && bv.value === null ? null : (av.value ?? 0) - (bv.value ?? 0),
      complete: av.complete && bv.complete,
      trace: av.trace || bv.trace,
    };
  }
  return out;
}

export function profileToTotals(p: NutrientProfile, factor: number): Totals {
  const t = {} as Totals;
  for (const k of NUTRIENT_KEYS) t[k] = scaleValue(p[k], factor);
  return t;
}

/** Fatores de Atwater usados na distribuição convencional das metas. */
export const ATWATER = { protein_g: 4, carbohydrate_g: 4, lipids_g: 9 } as const;

/** kcal calculadas pelos macros (Atwater 4/4/9), para comparar com a kcal da tabela. */
export function atwaterKcal(t: Totals): number {
  return (
    (t.protein_g.value ?? 0) * 4 + (t.carbohydrate_g.value ?? 0) * 4 + (t.lipids_g.value ?? 0) * 9
  );
}
