/**
 * Nutrientes e soma com distinção entre "desconhecido", "traço" e "zero".
 *
 * - number          → valor conhecido (0 é zero de verdade)
 * - { trace: true } → "Tr" na tabela (presente em quantidade não mensurável; soma como 0, mas sinaliza)
 * - null            → valor não publicado/desconhecido (não soma; torna o total "incompleto")
 */
export type NutrientValue = number | { trace: true } | null;

export const NUTRIENTS = {
  energy_kcal: { label: "Energia", unit: "kcal", short: "kcal", group: "macro" },
  protein_g: { label: "Proteínas", unit: "g", short: "PTN", group: "macro" },
  carbohydrate_g: { label: "Carboidratos", unit: "g", short: "CHO", group: "macro" },
  lipids_g: { label: "Lipídios", unit: "g", short: "LIP", group: "macro" },
  dietary_fiber_g: { label: "Fibra alimentar", unit: "g", short: "Fibra", group: "outros" },
  sugars_g: { label: "Açúcares", unit: "g", short: "Açúc", group: "outros" },
  added_sugars_g: { label: "Açúcares adicionados", unit: "g", short: "Açúc ad.", group: "outros" },
  saturated_g: { label: "Gordura saturada", unit: "g", short: "Sat", group: "gorduras" },
  monounsaturated_g: { label: "Gordura monoinsaturada", unit: "g", short: "Mono", group: "gorduras" },
  polyunsaturated_g: { label: "Gordura poli-insaturada", unit: "g", short: "Poli", group: "gorduras" },
  trans_g: { label: "Gordura trans", unit: "g", short: "Trans", group: "gorduras" },
  cholesterol_mg: { label: "Colesterol", unit: "mg", short: "Col", group: "gorduras" },
  calcium_mg: { label: "Cálcio", unit: "mg", short: "Ca", group: "minerais" },
  iron_mg: { label: "Ferro", unit: "mg", short: "Fe", group: "minerais" },
  magnesium_mg: { label: "Magnésio", unit: "mg", short: "Mg", group: "minerais" },
  phosphorus_mg: { label: "Fósforo", unit: "mg", short: "P", group: "minerais" },
  potassium_mg: { label: "Potássio", unit: "mg", short: "K", group: "minerais" },
  sodium_mg: { label: "Sódio", unit: "mg", short: "Na", group: "minerais" },
  zinc_mg: { label: "Zinco", unit: "mg", short: "Zn", group: "minerais" },
  copper_mg: { label: "Cobre", unit: "mg", short: "Cu", group: "minerais" },
  manganese_mg: { label: "Manganês", unit: "mg", short: "Mn", group: "minerais" },
  selenium_mcg: { label: "Selênio", unit: "mcg", short: "Se", group: "minerais" },
  iodine_mcg: { label: "Iodo", unit: "mcg", short: "I", group: "minerais" },
  vitamin_a_mcg: { label: "Vitamina A (RAE)", unit: "mcg", short: "Vit A", group: "vitaminas" },
  retinol_mcg: { label: "Retinol", unit: "mcg", short: "Retinol", group: "vitaminas" },
  thiamine_mg: { label: "Vitamina B1 (tiamina)", unit: "mg", short: "B1", group: "vitaminas" },
  riboflavin_mg: { label: "Vitamina B2 (riboflavina)", unit: "mg", short: "B2", group: "vitaminas" },
  niacin_mg: { label: "Vitamina B3 (niacina)", unit: "mg", short: "B3", group: "vitaminas" },
  pantothenic_mg: { label: "Vitamina B5 (ác. pantotênico)", unit: "mg", short: "B5", group: "vitaminas" },
  pyridoxine_mg: { label: "Vitamina B6 (piridoxina)", unit: "mg", short: "B6", group: "vitaminas" },
  biotin_mcg: { label: "Vitamina B7 (biotina)", unit: "mcg", short: "B7", group: "vitaminas" },
  folate_mcg: { label: "Vitamina B9 (folato, DFE)", unit: "mcg", short: "B9", group: "vitaminas" },
  cobalamin_mcg: { label: "Vitamina B12 (cobalamina)", unit: "mcg", short: "B12", group: "vitaminas" },
  vitamin_c_mg: { label: "Vitamina C", unit: "mg", short: "Vit C", group: "vitaminas" },
  vitamin_d_mcg: { label: "Vitamina D", unit: "mcg", short: "Vit D", group: "vitaminas" },
  vitamin_e_mg: { label: "Vitamina E", unit: "mg", short: "Vit E", group: "vitaminas" },
  vitamin_k_mcg: { label: "Vitamina K", unit: "mcg", short: "Vit K", group: "vitaminas" },
} as const;

export const NUTRIENT_GROUPS = { macro: "Energia e macronutrientes", outros: "Fibra e açúcares", gorduras: "Gorduras", minerais: "Minerais", vitaminas: "Vitaminas" } as const;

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
