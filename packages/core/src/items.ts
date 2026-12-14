import { z } from "zod";
import type { NutrientProfile } from "./nutrients";

/** Ordem de prioridade das fontes na busca. */
export const FOOD_SOURCES = {
  TACO: { label: "TACO 4ª ed.", priority: 1 },
  TBCA: { label: "TBCA", priority: 2 },
  IBGE: { label: "IBGE/POF", priority: 2 },
  FATSECRET: { label: "FatSecret", priority: 3 },
  ROTULO: { label: "Rótulo (cadastro próprio)", priority: 4 },
  RECEITA: { label: "Receita própria", priority: 5 },
} as const;
export type FoodSourceCode = keyof typeof FOOD_SOURCES;

export const UNITS = ["g", "ml", "unidade", "porcao", "medida"] as const;
export type Unit = (typeof UNITS)[number];
export const UNIT_LABEL: Record<Unit, string> = {
  g: "g",
  ml: "ml",
  unidade: "unidade(s)",
  porcao: "porção(ões)",
  medida: "medida caseira",
};

export interface HouseholdMeasure {
  label: string; // "colher de sopa cheia", "unidade média", "fatia"
  grams: number; // gramas equivalentes a 1 medida
  source?: string; // ex.: "IBGE POF 2008-2009"
}

/** Alimento como o motor precisa conhecê-lo (cópia/snapshot). */
export interface FoodSnapshot {
  foodId: string;
  name: string;
  brand?: string | null;
  source: FoodSourceCode;
  sourceRef?: string | null; // ex.: "TACO #3"
  preparation?: string | null; // cru, cozido, grelhado, drenado…
  /** base dos nutrientes: normalmente 100 g; produtos por rótulo podem ser por porção convertida */
  basisGrams: number;
  /** densidade para converter ml → g (1 para água/leite aproximado; null = sem equivalência) */
  gramsPerMl?: number | null;
  nutrients: NutrientProfile;
  measures?: HouseholdMeasure[];
  /** palavras para checar alergias/intolerâncias (ingredientes do rótulo ou da receita) */
  ingredients?: string[] | null;
  /** alergênicos declarados (rótulo) */
  allergens?: string[] | null;
  /** receita: ingredientes expandidos por grama da receita (para lista de compras) */
  recipeIngredients?: { foodId: string; name: string; gramsPerGram: number }[] | null;
}

/** Item com quantidade dentro de uma refeição (biblioteca ou plano). */
export interface MealItem {
  id: string;
  food: FoodSnapshot;
  quantity: number;
  unit: Unit;
  /** para unidade/porção/medida: qual medida e quantos gramas por medida */
  measure?: HouseholdMeasure | null;
  note?: string | null;
}

export const mealItemInput = z.object({
  quantity: z.number().positive("Quantidade deve ser maior que zero").max(10000),
  unit: z.enum(UNITS),
  measure: z.object({ label: z.string().min(1), grams: z.number().positive() }).nullish(),
});

export class UnitConversionError extends Error {}

/** Converte a quantidade do item em gramas. Lança erro quando não há equivalência válida. */
export function itemGrams(item: Pick<MealItem, "quantity" | "unit" | "measure" | "food">): number {
  switch (item.unit) {
    case "g":
      return item.quantity;
    case "ml": {
      const d = item.food.gramsPerMl;
      if (!d) throw new UnitConversionError(`Sem equivalência ml→g para ${item.food.name}`);
      return item.quantity * d;
    }
    case "unidade":
    case "porcao":
    case "medida": {
      if (!item.measure?.grams)
        throw new UnitConversionError(`Informe a medida (em gramas) para ${item.food.name}`);
      return item.quantity * item.measure.grams;
    }
  }
}

/** "50 g"; com long = true (descrição para o paciente, Jorge 14/12) escreve por extenso: "50 gramas", "200 ml". */
export function describeQuantity(item: MealItem, long = false): string {
  const q = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(item.quantity);
  const gUnit = (n: number) => (long ? (n === 1 ? "grama" : "gramas") : "g");
  if (item.unit === "g") return `${q} ${gUnit(item.quantity)}`;
  if (item.unit === "ml") return `${q} ml`;
  const g = safeGrams(item);
  const label = item.measure?.label ?? UNIT_LABEL[item.unit];
  const grams = g !== null ? ` (${Math.round(g)} ${gUnit(Math.round(g))})` : "";
  // rótulos que já trazem número ("1 scoop", "2 fatias"): 1 → só o rótulo; outros → "2 × 1 scoop"
  if (/^\d/.test(label)) return `${item.quantity === 1 ? label : `${q} × ${label}`}${grams}`;
  return `${q} ${label}${grams}`;
}

export function safeGrams(item: MealItem): number | null {
  try {
    return itemGrams(item);
  } catch {
    return null;
  }
}

/** Nome curto do alimento para a descrição: "Batata, inglesa, cozida" → "Batata inglesa cozida". */
export function shortFoodName(name: string): string {
  return name.replace(/\s*,\s*/g, " ").replace(/\s+/g, " ").trim();
}

/** Texto padrão da "Descrição para o paciente": "Batata inglesa cozida (50 g)". O nutricionista completa com "OU …". */
export function defaultItemNote(item: Pick<MealItem, "food" | "quantity" | "unit" | "measure">): string {
  return `${shortFoodName(item.food.name)}${item.food.brand ? ` ${item.food.brand}` : ""} (${describeQuantity(item as MealItem, true)})`;
}

/** O que o paciente lê para o item: a descrição escrita pelo nutricionista ou, sem ela, nome + quantidade. */
export function itemText(item: MealItem): { text: string; quantity: string | null } {
  const note = item.note?.trim();
  if (note) return { text: note, quantity: null };
  return { text: `${item.food.name}${item.food.brand ? ` (${item.food.brand})` : ""}`, quantity: describeQuantity(item) };
}
