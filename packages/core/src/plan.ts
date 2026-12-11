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
  time: string; // "07:30"; "" = refeição sem horário
  options: MealOption[];
  /** Quando a refeição foi criada (ms). Ordena as refeições sem horário entre si. */
  createdAt?: number;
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

/**
 * Ordem das refeições (Jorge, 11/12): as sem horário vêm sempre primeiro, na ordem em que foram criadas;
 * depois as com horário, pelo horário.
 */
export function compareSlots(a: Pick<MealSlot, "time" | "createdAt">, b: Pick<MealSlot, "time" | "createdAt">): number {
  const at = a.time?.trim() ?? "", bt = b.time?.trim() ?? "";
  if (!at && !bt) return (a.createdAt ?? 0) - (b.createdAt ?? 0);
  if (!at) return -1;
  if (!bt) return 1;
  return at.localeCompare(bt);
}
export function sortSlots(slots: MealSlot[]): MealSlot[] {
  return [...slots].sort(compareSlots);
}
/** "07:30 · Café da manhã", ou só "Café da manhã" quando a refeição não tem horário. */
export const slotHeading = (s: Pick<MealSlot, "time" | "label">, sep = " · ") => (s.time?.trim() ? `${s.time}${sep}${s.label}` : s.label);
