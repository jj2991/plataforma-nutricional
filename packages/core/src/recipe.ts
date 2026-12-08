/** Receita: ingredientes + rendimento + porção. Vira um FoodSnapshot por 100 g da preparação pronta. */
import { computeItems } from "./engine";
import type { FoodSnapshot, HouseholdMeasure, MealItem } from "./items";
import { NUTRIENT_KEYS, type NutrientProfile } from "./nutrients";

export interface RecipeDef {
  id: string;
  name: string;
  ingredients: MealItem[];
  yieldGrams: number; // peso final pronto (considera perdas/ganhos de cocção)
  portionGrams: number;
  portionLabel?: string; // "fatia", "porção"
  instructions?: string | null;
}

export function recipeToFood(r: RecipeDef): FoodSnapshot {
  const t = computeItems(r.ingredients);
  const factor = 100 / r.yieldGrams;
  const nutrients: NutrientProfile = {};
  for (const k of NUTRIENT_KEYS) {
    const a = t[k];
    nutrients[k] = a.complete && a.value !== null ? a.value * factor : null;
  }
  const measures: HouseholdMeasure[] = [{ label: r.portionLabel ?? "porção", grams: r.portionGrams, source: "Receita" }];
  const totalIngredientGrams = r.ingredients.reduce((s, i) => s + (i.unit === "g" ? i.quantity : 0), 0);
  return {
    foodId: `recipe:${r.id}`,
    name: r.name,
    source: "RECEITA",
    sourceRef: null,
    basisGrams: 100,
    nutrients,
    measures,
    ingredients: r.ingredients.map((i) => i.food.name),
    recipeIngredients: r.ingredients.map((i) => ({
      foodId: i.food.foodId,
      name: i.food.name,
      gramsPerGram: (i.unit === "g" ? i.quantity : 0) / r.yieldGrams,
    })),
    preparation: totalIngredientGrams ? `rende ${r.yieldGrams} g` : null,
  };
}
