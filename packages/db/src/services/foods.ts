import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { expandQuery, FOOD_SOURCES, normalize, type FoodSnapshot, type NutrientKey, type NutrientProfile } from "@porcao/core";
import { db } from "../client";
import { foods, foodSources } from "../schema";
import { audit, Invalid, NotFound, requireStaff, type Actor } from "./context";

export type FoodRow = typeof foods.$inferSelect;

export function toSnapshot(f: FoodRow): FoodSnapshot {
  return {
    foodId: f.id,
    name: f.name,
    brand: f.brand,
    source: f.sourceCode as FoodSnapshot["source"],
    sourceRef: f.sourceRef ? `${FOOD_SOURCES[f.sourceCode as keyof typeof FOOD_SOURCES]?.label ?? f.sourceCode} #${f.sourceRef}` : null,
    preparation: f.preparation,
    basisGrams: f.basisGrams,
    gramsPerMl: f.gramsPerMl,
    nutrients: f.nutrients,
    measures: f.measures,
    ingredients: f.ingredients,
    allergens: f.allergens,
  };
}

export interface FoodSearch {
  q?: string;
  source?: string;
  group?: string;
  /** busca por nutriente: ex. { nutrient: "protein_g", min: 20 } (por 100 g) */
  nutrient?: NutrientKey;
  min?: number;
  limit?: number;
}

/** Busca sem acento, com sinônimos, marca e grupo; ordena pela prioridade da fonte (TACO primeiro). */
export async function searchFoods(actor: Actor, s: FoodSearch) {
  requireStaff(actor);
  const conds = [eq(foods.archived, false), or(isNull(foods.ownerId), eq(foods.ownerId, actor.nutritionistId))!];
  if (s.source) conds.push(eq(foods.sourceCode, s.source));
  if (s.group) conds.push(eq(foods.groupName, s.group));
  if (s.q?.trim()) {
    const variants = expandQuery(s.q);
    conds.push(
      or(...variants.map((v) => and(...v.split(" ").filter(Boolean).map((w) => sql`${foods.searchText} like ${"%" + w + "%"}`))!))!,
    );
  }
  if (s.nutrient && s.min !== undefined)
    conds.push(sql`(${foods.nutrients}->>${s.nutrient})::float * 100 / ${foods.basisGrams} >= ${s.min}`);
  const rows = await db
    .select({ f: foods, priority: foodSources.priority })
    .from(foods)
    .innerJoin(foodSources, eq(foodSources.code, foods.sourceCode))
    .where(and(...conds))
    .orderBy(foodSources.priority, sql`length(${foods.name})`, foods.name)
    .limit(s.limit ?? 30);
  return rows.map((r) => r.f);
}

/** Alimentos equivalentes: mesmo grupo, energia por 100 g parecida (±15%). */
export async function equivalentFoods(actor: Actor, foodId: string) {
  requireStaff(actor);
  const f = await db.query.foods.findFirst({ where: eq(foods.id, foodId) });
  if (!f) throw new NotFound();
  const kcal = Number(f.nutrients.energy_kcal ?? 0) * (100 / f.basisGrams);
  return db.select().from(foods).where(and(
    eq(foods.groupName, f.groupName ?? ""),
    sql`${foods.id} <> ${f.id}`,
    sql`abs((${foods.nutrients}->>'energy_kcal')::float * 100 / ${foods.basisGrams} - ${kcal}) <= ${kcal * 0.15}`,
  )).limit(20);
}

export async function getFoods(ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(foods).where(inArray(foods.id, ids));
}

export interface LabelInput {
  name: string;
  brand?: string;
  portionGrams: number; // porção do rótulo em g (ou ml convertido)
  portionLabel?: string; // "1 scoop", "2 fatias"
  gramsPerMl?: number | null;
  householdMeasures?: { label: string; grams: number }[];
  nutrients: Partial<Record<NutrientKey, number | null>>; // valores POR PORÇÃO do rótulo
  ingredients?: string[];
  allergens?: string[];
  groupName?: string;
}

function labelValues(actor: Actor, v: LabelInput) {
  if (!v.name?.trim()) throw new Invalid("Informe a descrição do alimento");
  if (!(v.portionGrams > 0)) throw new Invalid("Informe a porção em gramas");
  for (const k of ["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g"] as const)
    if (v.nutrients[k] === undefined || v.nutrients[k] === null) throw new Invalid("Preencha calorias, proteínas, carboidratos e lipídios (use 0 se for zero)");
  const nutrients: NutrientProfile = {};
  for (const [k, val] of Object.entries(v.nutrients)) nutrients[k as NutrientKey] = val === null || val === undefined || Number.isNaN(val) ? null : Number(val);
  const measures = [
    { label: v.portionLabel || "porção", grams: v.portionGrams, source: "Meus alimentos" },
    ...(v.householdMeasures ?? []).filter((m) => m.label?.trim() && m.grams > 0).map((m) => ({ label: m.label.trim(), grams: m.grams, source: "Meus alimentos" })),
  ];
  return {
    sourceCode: "ROTULO",
    ownerId: actor.nutritionistId,
    name: v.name.trim(),
    brand: v.brand?.trim() || null,
    groupName: v.groupName?.trim() || "Meus alimentos",
    preparation: null,
    basisGrams: v.portionGrams,
    gramsPerMl: v.gramsPerMl ?? null,
    nutrients,
    measures,
    ingredients: v.ingredients?.length ? v.ingredients : null,
    allergens: v.allergens?.length ? v.allergens : null,
    searchText: normalize([v.name, v.brand, v.groupName, "meus alimentos rotulo"].filter(Boolean).join(" ")),
  };
}

/** Meus alimentos (cadastro próprio, ex.: pelo rótulo): valores por porção, já disponível para uso. */
export async function createLabelFood(actor: Actor, v: LabelInput) {
  requireStaff(actor);
  const [row] = await db.insert(foods).values(labelValues(actor, v)).returning();
  await db.update(foodSources).set({ importedCount: sql`${foodSources.importedCount} + 1` }).where(eq(foodSources.code, "ROTULO"));
  await audit(actor, "create", "food", row.id, null, { source: "ROTULO" });
  return row;
}

async function ownFood(actor: Actor, id: string) {
  requireStaff(actor);
  const f = await db.query.foods.findFirst({ where: and(eq(foods.id, id), eq(foods.ownerId, actor.nutritionistId), eq(foods.archived, false)) });
  if (!f) throw new NotFound("Alimento não encontrado");
  return f;
}
/** Editar um alimento meu: nova revisão; dietas já montadas guardam cópia e não mudam. */
export async function updateLabelFood(actor: Actor, id: string, v: LabelInput) {
  const f = await ownFood(actor, id);
  const [row] = await db.update(foods).set({ ...labelValues(actor, v), revision: f.revision + 1, updatedAt: new Date() }).where(eq(foods.id, id)).returning();
  await audit(actor, "update", "food", id, null, { revision: row.revision });
  return row;
}
export async function deleteLabelFood(actor: Actor, id: string) {
  await ownFood(actor, id);
  await db.update(foods).set({ archived: true, updatedAt: new Date() }).where(eq(foods.id, id));
  await db.update(foodSources).set({ importedCount: sql`greatest(${foodSources.importedCount} - 1, 0)` }).where(eq(foodSources.code, "ROTULO"));
  await audit(actor, "delete", "food", id, null, undefined);
  return { ok: true };
}
export async function listMyFoods(actor: Actor) {
  requireStaff(actor);
  return db.select().from(foods).where(and(eq(foods.ownerId, actor.nutritionistId), eq(foods.archived, false))).orderBy(foods.name);
}

/** Atualizar um alimento cria nova revisão; dietas existentes guardam snapshot e não mudam. */
export async function updateFoodNutrients(actor: Actor, foodId: string, nutrients: NutrientProfile) {
  requireStaff(actor);
  const f = await db.query.foods.findFirst({ where: eq(foods.id, foodId) });
  if (!f) throw new NotFound();
  // tabelas oficiais só mudam por importação; o nutricionista edita os próprios cadastros
  if (!f.ownerId || f.ownerId !== actor.nutritionistId) throw new NotFound();
  const [row] = await db.update(foods).set({ nutrients: { ...f.nutrients, ...nutrients }, revision: f.revision + 1, updatedAt: new Date() }).where(eq(foods.id, foodId)).returning();
  return row;
}

export async function listSources() {
  return db.select().from(foodSources).orderBy(foodSources.priority);
}
