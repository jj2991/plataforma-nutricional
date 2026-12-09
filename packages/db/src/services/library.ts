import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { computeItems, recipeToFood, uid, duplicateItems, type MealItem, type Unit, type FoodSnapshot, type RecipeDef, mealItemInput, MEAL_CATEGORIES } from "@porcao/core";
import { db } from "../client";
import { mealTemplates, mealTemplateVersions, recipes, dayTemplates } from "../schema";
import { audit, Invalid, NotFound, requireStaff, type Actor } from "./context";
import { getFoods, toSnapshot } from "./foods";

export interface ItemInput {
  foodId: string; // id do alimento ou "recipe:<id>"
  quantity: number;
  unit: Unit;
  measureLabel?: string | null;
  measureGrams?: number | null;
  note?: string | null;
}

/** Monta MealItems a partir de ids, copiando os dados nutricionais (snapshot). */
export async function buildItems(actor: Actor, inputs: ItemInput[]): Promise<MealItem[]> {
  const foodIds = inputs.filter((i) => !i.foodId.startsWith("recipe:")).map((i) => i.foodId);
  const recipeIds = inputs.filter((i) => i.foodId.startsWith("recipe:")).map((i) => i.foodId.slice(7));
  const rows = await getFoods(foodIds);
  const recs = recipeIds.length ? await db.select().from(recipes).where(inArray(recipes.id, recipeIds)) : [];
  const snaps = new Map<string, FoodSnapshot>();
  for (const r of rows) {
    if (r.ownerId && r.ownerId !== actor.nutritionistId) continue;
    snaps.set(r.id, toSnapshot(r));
  }
  for (const r of recs) if (r.ownerId === actor.nutritionistId) snaps.set(`recipe:${r.id}`, recipeToFood(r.definition));
  return inputs.map((i) => {
    const food = snaps.get(i.foodId);
    if (!food) throw new Invalid(`Alimento não encontrado: ${i.foodId}`);
    let measure = null;
    if (i.unit !== "g" && i.unit !== "ml") {
      measure = i.measureGrams
        ? { label: i.measureLabel ?? i.unit, grams: i.measureGrams }
        : food.measures?.find((m) => m.label === i.measureLabel) ?? food.measures?.[0] ?? null;
      if (!measure) throw new Invalid(`Sem medida caseira válida para ${food.name}`);
    }
    const parsed = mealItemInput.safeParse({ quantity: i.quantity, unit: i.unit, measure });
    if (!parsed.success) throw new Invalid(parsed.error.issues[0].message);
    return { id: uid("it_"), food, quantity: i.quantity, unit: i.unit, measure, note: i.note ?? null };
  });
}

export interface TemplateInput {
  name: string;
  category: keyof typeof MEAL_CATEGORIES;
  tags?: string[];
  groupName?: string | null;
  notes?: string | null;
  preparation?: string | null;
  favorite?: boolean;
}

async function insertVersion(templateId: string, versionNumber: number, items: MealItem[]) {
  const [v] = await db.insert(mealTemplateVersions).values({ templateId, versionNumber, items, totals: computeItems(items) }).returning();
  await db.update(mealTemplates).set({ currentVersionId: v.id, updatedAt: new Date() }).where(eq(mealTemplates.id, templateId));
  return v;
}

export async function createTemplate(actor: Actor, t: TemplateInput, items: ItemInput[] | MealItem[]) {
  requireStaff(actor);
  if (!t.name.trim()) throw new Invalid("Dê um nome à refeição");
  if (!(t.category in MEAL_CATEGORIES)) throw new Invalid("Categoria inválida");
  const built = isBuilt(items) ? items.map((i) => ({ ...structuredClone(i), id: uid("it_") })) : await buildItems(actor, items);
  const [tpl] = await db.insert(mealTemplates).values({
    ownerId: actor.nutritionistId,
    name: t.name.trim(),
    category: t.category,
    tags: t.tags ?? [],
    groupName: t.groupName ?? null,
    notes: t.notes ?? null,
    preparation: t.preparation ?? null,
    favorite: t.favorite ?? false,
  }).returning();
  const v = await insertVersion(tpl.id, 1, built);
  await audit(actor, "create", "meal_template", tpl.id);
  return { ...tpl, currentVersionId: v.id, currentVersion: v };
}

function isBuilt(x: ItemInput[] | MealItem[]): x is MealItem[] {
  return x.length > 0 && "food" in x[0];
}

async function ownTemplate(actor: Actor, id: string) {
  requireStaff(actor);
  const t = await db.query.mealTemplates.findFirst({ where: and(eq(mealTemplates.id, id), eq(mealTemplates.ownerId, actor.nutritionistId), isNull(mealTemplates.deletedAt)) });
  if (!t) throw new NotFound("Refeição não encontrada");
  return t;
}

/** Editar itens = nova versão. Versões antigas (e planos que as usaram) ficam intactas. */
export async function updateTemplateItems(actor: Actor, id: string, items: ItemInput[] | MealItem[]) {
  await ownTemplate(actor, id);
  const built = isBuilt(items) ? items : await buildItems(actor, items);
  const last = await db.query.mealTemplateVersions.findFirst({ where: eq(mealTemplateVersions.templateId, id), orderBy: desc(mealTemplateVersions.versionNumber) });
  const v = await insertVersion(id, (last?.versionNumber ?? 0) + 1, built);
  await audit(actor, "new_version", "meal_template", id, null, { version: v.versionNumber });
  return v;
}

export async function updateTemplateMeta(actor: Actor, id: string, patch: Partial<TemplateInput> & { archived?: boolean }) {
  await ownTemplate(actor, id);
  const [t] = await db.update(mealTemplates).set({ ...patch, updatedAt: new Date() }).where(eq(mealTemplates.id, id)).returning();
  return t;
}

/** Duplicar: quantidades independentes; multiplicador global é atalho opcional. */
/** Excluir refeição salva (exclusão lógica). Dietas já montadas guardam cópia e não mudam. */
export async function deleteTemplate(actor: Actor, id: string) {
  await ownTemplate(actor, id);
  await db.update(mealTemplates).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(mealTemplates.id, id));
  await audit(actor, "delete", "meal_template", id, null, undefined);
  return { ok: true };
}

export async function duplicateTemplate(actor: Actor, id: string, name: string, multiplier = 1, overrides: Record<string, number> = {}) {
  const t = await ownTemplate(actor, id);
  const v = await db.query.mealTemplateVersions.findFirst({ where: eq(mealTemplateVersions.id, t.currentVersionId!) });
  const items = duplicateItems(v!.items, multiplier).map((i) => (overrides[i.food.foodId] !== undefined ? { ...i, quantity: overrides[i.food.foodId] } : i));
  return createTemplate(actor, { name, category: t.category as TemplateInput["category"], tags: t.tags, groupName: t.groupName, notes: t.notes, preparation: t.preparation }, items);
}

export async function listTemplates(actor: Actor, opts: { includeArchived?: boolean } = {}) {
  requireStaff(actor);
  const rows = await db
    .select({ t: mealTemplates, v: mealTemplateVersions })
    .from(mealTemplates)
    .innerJoin(mealTemplateVersions, eq(mealTemplateVersions.id, mealTemplates.currentVersionId))
    .where(and(eq(mealTemplates.ownerId, actor.nutritionistId), isNull(mealTemplates.deletedAt), opts.includeArchived ? undefined : eq(mealTemplates.archived, false)))
    .orderBy(mealTemplates.category, mealTemplates.name);
  return rows.map(({ t, v }) => ({
    id: t.id, name: t.name, category: t.category as TemplateInput["category"], tags: t.tags, favorite: t.favorite, archived: t.archived,
    groupName: t.groupName, notes: t.notes, preparation: t.preparation,
    currentVersion: { id: v.id, templateId: v.templateId, versionNumber: v.versionNumber, items: v.items, createdAt: v.createdAt.toISOString() },
    totals: v.totals,
  }));
}

export async function getTemplateVersion(actor: Actor, versionId: string) {
  requireStaff(actor);
  const v = await db.query.mealTemplateVersions.findFirst({ where: eq(mealTemplateVersions.id, versionId) });
  if (!v) throw new NotFound();
  await ownTemplate(actor, v.templateId);
  return v;
}

export async function templateHistory(actor: Actor, id: string) {
  await ownTemplate(actor, id);
  return db.select().from(mealTemplateVersions).where(eq(mealTemplateVersions.templateId, id)).orderBy(desc(mealTemplateVersions.versionNumber));
}

// ───── Receitas ─────
type RecipeInput = { name: string; ingredients: ItemInput[] | MealItem[]; yieldGrams: number; portionGrams: number; portionLabel?: string; instructions?: string | null };
async function recipeDef(actor: Actor, id: string, v: RecipeInput): Promise<RecipeDef> {
  if (!v.name?.trim()) throw new Invalid("Dê um nome para a receita");
  if (!(v.yieldGrams > 0) || !(v.portionGrams > 0)) throw new Invalid("Informe rendimento e porção em gramas");
  if (!v.ingredients?.length) throw new Invalid("Adicione ao menos um ingrediente");
  const ingredients = isBuilt(v.ingredients) ? v.ingredients : await buildItems(actor, v.ingredients);
  return { id, name: v.name.trim(), ingredients, yieldGrams: v.yieldGrams, portionGrams: v.portionGrams, portionLabel: v.portionLabel, instructions: v.instructions ?? null };
}
async function ownRecipe(actor: Actor, id: string) {
  requireStaff(actor);
  const r = await db.query.recipes.findFirst({ where: and(eq(recipes.id, id), eq(recipes.ownerId, actor.nutritionistId)) });
  if (!r) throw new NotFound();
  return r;
}
export async function createRecipe(actor: Actor, v: RecipeInput & { favorite?: boolean }) {
  requireStaff(actor);
  const id = crypto.randomUUID();
  const definition = await recipeDef(actor, id, v);
  const [r] = await db.insert(recipes).values({ id, ownerId: actor.nutritionistId, name: definition.name, definition, favorite: !!v.favorite }).returning();
  return r;
}
/** Editar receita: dietas e refeições que já usam a receita guardam cópia e não mudam. */
export async function updateRecipe(actor: Actor, id: string, v: RecipeInput) {
  await ownRecipe(actor, id);
  const definition = await recipeDef(actor, id, v);
  const [r] = await db.update(recipes).set({ name: definition.name, definition, updatedAt: new Date() }).where(eq(recipes.id, id)).returning();
  return r;
}
export async function patchRecipe(actor: Actor, id: string, patch: { favorite?: boolean; archived?: boolean }) {
  await ownRecipe(actor, id);
  const set: Partial<typeof recipes.$inferInsert> = { updatedAt: new Date() };
  if (patch.favorite !== undefined) set.favorite = !!patch.favorite;
  if (patch.archived !== undefined) set.archived = !!patch.archived;
  const [r] = await db.update(recipes).set(set).where(eq(recipes.id, id)).returning();
  return r;
}
export async function duplicateRecipe(actor: Actor, id: string, name?: string) {
  const r = await ownRecipe(actor, id);
  return createRecipe(actor, { ...r.definition, name: name?.trim() || `${r.name} (cópia)`, ingredients: duplicateItems(r.definition.ingredients) });
}
export async function listRecipes(actor: Actor) {
  requireStaff(actor);
  return db.select().from(recipes).where(and(eq(recipes.ownerId, actor.nutritionistId), eq(recipes.archived, false))).orderBy(desc(recipes.favorite), recipes.name);
}

// ───── Modelos de dia (cardápios) ─────
export async function saveDayTemplate(actor: Actor, name: string, document: import("@porcao/core").PlanDocument) {
  requireStaff(actor);
  if (!name?.trim()) throw new Invalid("Dê um nome para o cardápio");
  const [d] = await db.insert(dayTemplates).values({ ownerId: actor.nutritionistId, name: name.trim(), document }).returning();
  return d;
}
export async function updateDayTemplate(actor: Actor, id: string, name: string, document: import("@porcao/core").PlanDocument) {
  requireStaff(actor);
  if (!name?.trim()) throw new Invalid("Dê um nome para o cardápio");
  const [d] = await db.update(dayTemplates).set({ name: name.trim(), document }).where(and(eq(dayTemplates.id, id), eq(dayTemplates.ownerId, actor.nutritionistId))).returning();
  if (!d) throw new NotFound();
  return d;
}
export async function deleteDayTemplate(actor: Actor, id: string) {
  requireStaff(actor);
  const [d] = await db.update(dayTemplates).set({ archived: true }).where(and(eq(dayTemplates.id, id), eq(dayTemplates.ownerId, actor.nutritionistId))).returning();
  if (!d) throw new NotFound();
  return { ok: true };
}
export async function listDayTemplates(actor: Actor) {
  requireStaff(actor);
  return db.select().from(dayTemplates).where(and(eq(dayTemplates.ownerId, actor.nutritionistId), eq(dayTemplates.archived, false))).orderBy(dayTemplates.name);
}
