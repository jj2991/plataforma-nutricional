/**
 * Lista de compras por período: considera uma escolha por grupo de alternativas
 * (a opção de referência, ou a escolhida pelo paciente), expande receitas em
 * ingredientes e consolida quantidades compatíveis (gramas).
 */
import { computeItem } from "./engine";
import type { DayPlan, PlanDocument } from "./plan";
import { referenceOption } from "./plan";

export interface ShoppingLine {
  foodId: string;
  name: string;
  grams: number;
  fromRecipe: boolean;
}

/** dayCounts: quantas vezes cada cardápio ocorre no período (ex.: treino 4×, descanso 3×). */
export function shoppingList(
  doc: PlanDocument,
  dayCounts: Record<string, number>,
  choices: Record<string, string> = {},
): ShoppingLine[] {
  const acc = new Map<string, ShoppingLine>();
  const add = (foodId: string, name: string, g: number, fromRecipe: boolean) => {
    const cur = acc.get(foodId) ?? { foodId, name, grams: 0, fromRecipe };
    cur.grams += g;
    acc.set(foodId, cur);
  };
  for (const day of doc.days as DayPlan[]) {
    const n = dayCounts[day.id] ?? 0;
    if (!n) continue;
    for (const slot of day.slots) {
      const opt = slot.options.find((o) => o.id === choices[slot.id]) ?? referenceOption(slot);
      if (!opt) continue;
      for (const it of opt.items) {
        const g = computeItem(it).grams;
        if (g === null) continue;
        const ri = it.food.recipeIngredients;
        if (ri?.length) for (const x of ri) add(x.foodId, x.name, x.gramsPerGram * g * n, true);
        else add(it.food.foodId, it.food.name, g * n, false);
      }
    }
  }
  return [...acc.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
