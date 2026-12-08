/**
 * Verificação de alergias, intolerâncias e aversões nas refeições, receitas e alternativas.
 * A correspondência é por palavras normalizadas + mapa de alergênicos comuns (editável abaixo).
 */
import { normalize } from "./text";
import type { MealItem } from "./items";
import type { MealOption, MealSlot } from "./plan";

/** Termo citado pelo paciente → palavras que indicam a presença no alimento. */
export const RESTRICTION_KEYWORDS: Record<string, string[]> = {
  leite: ["leite", "queijo", "iogurte", "manteiga", "requeijao", "creme de leite", "whey", "soro de leite", "lactose", "nata", "ricota", "mucarela", "muzzarela", "doce de leite", "chocolate ao leite", "caseina"],
  lactose: ["leite", "queijo", "iogurte", "manteiga", "requeijao", "creme de leite", "soro de leite", "lactose", "nata", "ricota", "mucarela", "doce de leite", "chocolate ao leite"],
  gluten: ["trigo", "pao", "macarrao", "biscoito", "bolo", "cevada", "centeio", "malte", "farinha de trigo", "torrada", "pizza", "gluten", "aveia"],
  ovo: ["ovo", "omelete", "maionese", "clara", "gema"],
  amendoim: ["amendoim", "pacoca", "pe-de-moleque"],
  castanhas: ["castanha", "noz", "nozes", "amendoa", "avela", "pistache", "macadamia"],
  soja: ["soja", "tofu", "edamame", "lecitina de soja", "shoyu"],
  peixe: ["peixe", "atum", "sardinha", "salmao", "tilapia", "bacalhau", "merluza", "pescada"],
  crustaceos: ["camarao", "lagosta", "caranguejo", "siri"],
  frutos_do_mar: ["camarao", "lula", "polvo", "marisco", "mexilhao", "ostra", "lagosta", "caranguejo", "siri"],
};

export type RestrictionKind = "alergia" | "intolerancia" | "aversao";
export const RESTRICTION_LABEL: Record<RestrictionKind, string> = {
  alergia: "Alergia",
  intolerancia: "Intolerância",
  aversao: "Não gosta",
};

export interface PatientRestrictions {
  allergies: string[];
  intolerances: string[];
  aversions: string[];
}

export interface RestrictionFlag {
  kind: RestrictionKind;
  term: string; // o que o paciente relatou
  itemName: string;
  matched: string; // palavra encontrada
  where: "alimento" | "ingrediente" | "alérgeno declarado";
  optionName?: string;
  reason: string;
}

export interface UnknownComposition {
  itemName: string;
  reason: string;
}

function keywordsFor(term: string): string[] {
  const n = normalize(term);
  const key = Object.keys(RESTRICTION_KEYWORDS).find((k) => n.includes(normalize(k)) || normalize(k).includes(n));
  const base = n.replace(/^(alergia|intolerancia) (a|ao|à|ou) /, "");
  return [...new Set([base, ...(key ? RESTRICTION_KEYWORDS[key].map(normalize) : [])])].filter(Boolean);
}

function containsWord(hay: string, w: string) {
  return new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay);
}

export function checkItems(items: MealItem[], r: PatientRestrictions, optionName?: string) {
  const flags: RestrictionFlag[] = [];
  const unknown: UnknownComposition[] = [];
  const groups: [RestrictionKind, string[]][] = [
    ["alergia", r.allergies],
    ["intolerancia", r.intolerances],
    ["aversao", r.aversions],
  ];
  for (const it of items) {
    const f = it.food;
    const name = normalize(f.name);
    const ingredients = (f.ingredients ?? []).map(normalize);
    const recipeIngr = (f.recipeIngredients ?? []).map((x) => normalize(x.name));
    const allergens = (f.allergens ?? []).map(normalize);
    for (const [kind, terms] of groups) {
      for (const term of terms) {
        if (!term.trim()) continue;
        for (const w of keywordsFor(term)) {
          let where: RestrictionFlag["where"] | null = null;
          if (containsWord(name, w)) where = "alimento";
          else if ([...ingredients, ...recipeIngr].some((x) => containsWord(x, w))) where = "ingrediente";
          else if (allergens.some((x) => containsWord(x, w))) where = "alérgeno declarado";
          if (where) {
            flags.push({
              kind,
              term,
              itemName: f.name,
              matched: w,
              where,
              optionName,
              reason: `${RESTRICTION_LABEL[kind]} a "${term}": ${where} "${f.name}" contém "${w}"`,
            });
            break;
          }
        }
      }
    }
    const isComposite = f.source === "ROTULO" || f.source === "FATSECRET" || f.source === "RECEITA";
    if (isComposite && !ingredients.length && !recipeIngr.length && !allergens.length) {
      unknown.push({ itemName: f.name, reason: "Lista de ingredientes não informada: não é possível garantir ausência de alérgenos." });
    }
  }
  return { flags, unknown };
}

/** Checa todas as opções de um horário (principal e alternativas). */
export function checkSlot(slot: MealSlot, r: PatientRestrictions) {
  const flags: RestrictionFlag[] = [];
  const unknown: UnknownComposition[] = [];
  for (const o of slot.options) {
    const res = checkItems(o.items, r, o.name);
    flags.push(...res.flags);
    unknown.push(...res.unknown);
  }
  return { flags, unknown };
}

export function checkOption(o: Pick<MealOption, "items" | "name">, r: PatientRestrictions) {
  return checkItems(o.items, r, o.name);
}
