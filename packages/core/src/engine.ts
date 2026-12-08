/**
 * Motor nutricional: calcula item → opção → horário → dia.
 * Tudo é recalculado a partir dos itens (nada de totais acumulados mutáveis),
 * por isso remover ou trocar um item desfaz exatamente a sua contribuição.
 */
import { itemGrams, type MealItem } from "./items";
import {
  atwaterKcal,
  emptyTotals,
  profileToTotals,
  sumTotals,
  type Totals,
} from "./nutrients";
import { referenceOption, type DayPlan, type MealOption, type MealSlot } from "./plan";

export interface ItemResult {
  grams: number | null;
  totals: Totals;
  error?: string;
}

export function computeItem(item: MealItem): ItemResult {
  let grams: number;
  try {
    grams = itemGrams(item);
  } catch (e) {
    const t = emptyTotals();
    for (const k of Object.keys(t) as (keyof Totals)[]) t[k] = { value: null, complete: false, trace: false };
    return { grams: null, totals: t, error: (e as Error).message };
  }
  return { grams, totals: profileToTotals(item.food.nutrients, grams / item.food.basisGrams) };
}

export function computeItems(items: MealItem[]): Totals {
  return sumTotals(items.map((i) => computeItem(i).totals));
}

export function computeOption(option: MealOption): Totals {
  return computeItems(option.items);
}

/** Totais do horário: só a opção escolhida (referência por padrão). Nunca soma alternativas. */
export function computeSlot(slot: MealSlot, chosenOptionId?: string): Totals {
  const opt = chosenOptionId
    ? slot.options.find((o) => o.id === chosenOptionId) ?? referenceOption(slot)
    : referenceOption(slot);
  return opt ? computeOption(opt) : emptyTotals();
}

/** simulate: { slotId: optionId } para simular uma alternativa no total do dia. */
export function computeDay(day: DayPlan, simulate: Record<string, string> = {}): Totals {
  return sumTotals(day.slots.map((s) => computeSlot(s, simulate[s.id])));
}

export function totalGrams(items: MealItem[]): number {
  return items.reduce((s, i) => s + (computeItem(i).grams ?? 0), 0);
}

export { atwaterKcal };
