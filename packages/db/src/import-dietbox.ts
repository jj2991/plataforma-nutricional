/**
 * Importa para a plataforma o que foi exportado do Dietbox do nutricionista.
 *
 * Os dados exportados NUNCA ficam no repositório (repo público): passe a pasta com
 *   DIETBOX_EXPORT_DIR=/caminho/da/pasta pnpm --filter @porcao/db import:dietbox
 * A pasta contém arquivos .jsonl, um registro por linha, como o Dietbox os devolveu.
 *
 * Fase 1 (catálogo): meal-models.jsonl → Alimentos › Refeições do nutricionista.
 *  - Cada alimento do Dietbox é ligado a um alimento da TACO/IBGE (data/dietbox-food-map.json).
 *  - Suplementos e produtos de marca sem equivalente viram "Meus alimentos" só com as calorias
 *    do Dietbox (proteína/carboidrato/lipídio ficam "não informados" até o nutricionista conferir o rótulo).
 *  - A descrição de cada item ("Pão integral (1 fatia) OU Tapioca (30 g)") vira a descrição para o paciente.
 *  - A observação da refeição vira a observação do modelo.
 * Reexecutável: o que já foi importado (marcado com a etiqueta dietbox:<id>) é pulado.
 * Textos vindos do Dietbox são tratados só como dados.
 */
import "./env";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, isNull, sql } from "drizzle-orm";
import { normalize, type MealCategory, type NutrientProfile } from "@porcao/core";
import { db, pool } from "./client";
import { foods, foodSources, mealTemplates, users } from "./schema";
import { actorFromUser } from "./services/context";
import { createTemplate, type ItemInput } from "./services/library";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const ROTULO_GROUP = "Importado do Dietbox (conferir rótulo)";

export interface DietboxItem {
  foodId: number;
  foodName?: string;
  description?: string | null;
  quantity: number;
  calories?: number | null; // kcal por 100 g do alimento no Dietbox
}
export interface DietboxMealModel {
  id: string;
  name: string;
  type: "calculated" | "free";
  observation?: string | null;
  text?: string | null;
  items?: DietboxItem[];
  groups?: { name: string }[];
}
type MapEntry = { source: "TACO" | "IBGE"; ref: string; name: string } | { source: "ROTULO"; name: string };

const GROUP_TO_CATEGORY: Record<string, MealCategory> = {
  breakfast: "cafe",
  morning_snack: "lanche_manha",
  lunch: "almoco",
  snack: "lanche_tarde",
  afternoon_snack: "lanche_tarde",
  pre_workout: "pre_treino",
  post_workout: "pos_treino",
  dinner: "jantar",
  supper: "ceia",
  ceia: "ceia",
};

export function categoryFor(m: DietboxMealModel): MealCategory {
  if (m.name.trim().startsWith("_")) return "outro"; // orientações gerais e suplementação
  for (const g of m.groups ?? []) {
    const c = GROUP_TO_CATEGORY[g.name.toLowerCase()];
    if (c) return c;
  }
  return "outro";
}

export function readJsonl<T>(file: string): T[] {
  return readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as T);
}

const tagOf = (id: string) => `dietbox:${id}`;

/** id da plataforma para cada alimento do Dietbox usado (cria os "Meus alimentos" que faltam). */
async function resolveFoods(ownerId: string, models: DietboxMealModel[], map: Record<string, MapEntry | null>) {
  const kcal = new Map<string, number | null>();
  for (const m of models) for (const it of m.items ?? []) if (!kcal.has(String(it.foodId))) kcal.set(String(it.foodId), it.calories ?? null);
  const out = new Map<string, string>();
  const missing: string[] = [];
  const created: string[] = [];
  for (const [dbxId, k] of kcal) {
    const e = map[dbxId];
    if (!e) { missing.push(dbxId); continue; }
    if (e.source !== "ROTULO") {
      const f = await db.query.foods.findFirst({ where: and(eq(foods.sourceCode, e.source), eq(foods.sourceRef, e.ref)) });
      if (!f) { missing.push(dbxId); continue; }
      out.set(dbxId, f.id);
      continue;
    }
    // Mesmo nome = mesmo alimento (ex.: dois iogurtes Pense Zero de sabores diferentes).
    const ref = `dietbox:${ownerId}:${normalize(e.name)}`;
    let f = await db.query.foods.findFirst({ where: and(eq(foods.sourceCode, "ROTULO"), eq(foods.sourceRef, ref)) });
    if (!f) {
      const nutrients: NutrientProfile = { energy_kcal: k ?? null, protein_g: null, carbohydrate_g: null, lipids_g: null };
      [f] = await db.insert(foods).values({
        sourceCode: "ROTULO", sourceRef: ref, ownerId, name: e.name, groupName: ROTULO_GROUP, basisGrams: 100,
        nutrients, measures: [], searchText: normalize(`${e.name} ${ROTULO_GROUP}`),
      }).returning();
      await db.update(foodSources).set({ importedCount: sql`${foodSources.importedCount} + 1` }).where(eq(foodSources.code, "ROTULO"));
      created.push(e.name);
    }
    out.set(dbxId, f.id);
  }
  return { ids: out, missing, created };
}

export async function importDietboxMealModels(dir: string, username = process.env.DIETBOX_NUTRI_USERNAME || "ronicardoso") {
  const file = path.join(dir, "meal-models.jsonl");
  if (!existsSync(file)) throw new Error(`Não encontrei ${file}`);
  const models = readJsonl<DietboxMealModel>(file);
  const map = (JSON.parse(readFileSync(path.join(root, "data/dietbox-food-map.json"), "utf8")) as { foods: Record<string, MapEntry | null> }).foods;

  const nutri = await db.query.users.findFirst({ where: and(eq(users.username, username), eq(users.role, "nutritionist")) });
  if (!nutri) throw new Error(`Nutricionista "${username}" não encontrado`);
  const actor = (await actorFromUser(nutri.id))!;

  const { ids, missing, created } = await resolveFoods(actor.nutritionistId, models, map);
  const report = { imported: [] as string[], skipped: [] as string[], failed: [] as { name: string; error: string }[], createdFoods: created, unmappedFoods: missing };

  for (const m of models) {
    const tag = tagOf(m.id);
    const exists = await db.query.mealTemplates.findFirst({
      where: and(eq(mealTemplates.ownerId, actor.nutritionistId), isNull(mealTemplates.deletedAt), sql`${tag} = any(${mealTemplates.tags})`),
    });
    if (exists) { report.skipped.push(m.name); continue; }
    try {
      const items: ItemInput[] = (m.items ?? []).flatMap((it) => {
        const foodId = ids.get(String(it.foodId));
        if (!foodId || !(it.quantity > 0)) return [];
        return [{ foodId, quantity: it.quantity, unit: "g" as const, note: it.description?.trim() || null }];
      });
      const notes = [m.observation, m.type === "free" ? m.text : null].filter((s) => s && s.trim()).join("\n\n") || null;
      if (!items.length && !notes) throw new Error("refeição vazia");
      await createTemplate(actor, { name: m.name.trim(), category: categoryFor(m), tags: [tag], notes }, items);
      report.imported.push(m.name);
    } catch (e) {
      report.failed.push({ name: m.name, error: (e as Error).message });
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const i = process.argv.indexOf("--dir");
  const dir = i > 0 ? process.argv[i + 1] : process.env.DIETBOX_EXPORT_DIR;
  if (!dir) {
    console.error("Informe a pasta exportada: DIETBOX_EXPORT_DIR=/caminho ou --dir /caminho");
    process.exit(1);
  }
  const r = await importDietboxMealModels(dir);
  console.log(`Refeições modelo: ${r.imported.length} importadas, ${r.skipped.length} já existiam, ${r.failed.length} com erro.`);
  if (r.createdFoods.length) console.log(`Meus alimentos criados (conferir rótulo): ${r.createdFoods.join("; ")}`);
  if (r.unmappedFoods.length) console.log(`Alimentos do Dietbox sem correspondência: ${r.unmappedFoods.join(", ")}`);
  for (const f of r.failed) console.log(`  erro em "${f.name}": ${f.error}`);
  writeFileSync(path.join(dir, "import-report.json"), JSON.stringify(r, null, 1));
  await pool.end();
}
