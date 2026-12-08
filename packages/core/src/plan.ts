/** Estrutura do plano alimentar (documento do rascunho e das versões publicadas). */
import type { MealItem } from "./items";

export const MEAL_CATEGORIES = {
  cafe: "Café da manhã",
  lanche_manha: "Lanche da manhã",
  almoco: "Almoço",
  lanche_tarde: "Lanche da tarde",
  pre_treino: "Pré-treino",
  pos_treino: "Pós-treino",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outro",
} as const;
export type MealCategory = keyof typeof MEAL_CATEGORIES;

/** De onde veio uma opção de refeição (para rastreabilidade; nunca é usado para recalcular). */
export interface OptionOrigin {
  templateId: string;
  versionId: string;
  versionNumber: number;
  templateName: string;
}

/** Uma opção de refeição: a principal (referência) ou uma alternativa oferecida ao paciente. */
export interface MealOption {
  id: string;
  name: string;
  items: MealItem[];
  origin?: OptionOrigin | null;
  /** true quando o nutricionista alterou algo depois de inserir da biblioteca */
  modified?: boolean;
  notes?: string | null;
}

/** Um horário do dia (café, almoço…). Soma apenas a opção de referência (ou a simulada). */
export interface MealSlot {
  id: string;
  label: string;
  category: MealCategory;
  time: string; // "07:30"
  options: MealOption[];
  referenceOptionId: string | null;
  notes?: string | null;
}

/** Um cardápio (dia da semana ou tipo de dia: treino/descanso). */
export interface DayPlan {
  id: string;
  name: string; // "Dia de treino"
  weekdays: number[]; // 0=domingo…6=sábado (vazio = qualquer dia)
  slots: MealSlot[];
}

export interface PlanDocument {
  days: DayPlan[];
  guidance?: string | null; // orientações gerais
  showNutrientsToPatient: boolean;
  waterGoalMl?: number | null;
}

export function emptyPlan(): PlanDocument {
  return { days: [], guidance: "", showNutrientsToPatient: false, waterGoalMl: 2500 };
}

export function referenceOption(slot: MealSlot): MealOption | null {
  if (!slot.options.length) return null;
  return slot.options.find((o) => o.id === slot.referenceOptionId) ?? slot.options[0];
}

export function sortSlots(slots: MealSlot[]): MealSlot[] {
  return [...slots].sort((a, b) => a.time.localeCompare(b.time));
}
