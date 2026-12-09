/**
 * Importa as Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil
 * (IBGE, POF 2008-2009, publicadas em 2011): 1.971 alimentos/preparações com macros,
 * gorduras, açúcares, minerais e vitaminas por 100 g de parte comestível.
 * Dados: data/ibge-foods.json, gerado das planilhas oficiais por scripts/ibge-para-json.py.
 * Reexecutável: pula se a versão dos dados já foi importada.
 */
import "./env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { normalize, SYNONYMS, type NutrientProfile } from "@porcao/core";
import { db, pool } from "./client";
import { foods, foodSources } from "./schema";

const DATA_VERSION = "ibge-2011-v1";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function synonymsFor(name: string): string {
  const n = normalize(name);
  return SYNONYMS.filter((g) => g.some((t) => n.includes(normalize(t)))).flat().join(" ");
}

export async function importIbge(force = false) {
  const data = JSON.parse(readFileSync(path.join(root, "data/ibge-foods.json"), "utf8")) as { foods: { id: string; name: string; preparation: string | null; group: string | null; nutrients: NutrientProfile }[] };
  const [src] = await db.select().from(foodSources).where(eq(foodSources.code, "IBGE"));
  if (!force && src?.version === DATA_VERSION && src.importedCount === data.foods.length) return 0;
  const rows = data.foods.map((f) => {
    const name = f.preparation ? `${f.name}, ${f.preparation.toLowerCase()}` : f.name;
    return {
      sourceCode: "IBGE", sourceRef: f.id, name, groupName: f.group, preparation: f.preparation, basisGrams: 100,
      gramsPerMl: f.group?.startsWith("Bebidas") ? 1.0 : null,
      nutrients: f.nutrients, measures: [],
      searchText: normalize(`${name} ${f.group ?? ""} ${synonymsFor(f.name)}`),
    };
  });
  for (let i = 0; i < rows.length; i += 250) {
    await db.insert(foods).values(rows.slice(i, i + 250)).onConflictDoUpdate({
      target: [foods.sourceCode, foods.sourceRef],
      set: { name: sql`excluded.name`, nutrients: sql`excluded.nutrients`, searchText: sql`excluded.search_text`, groupName: sql`excluded.group_name`, preparation: sql`excluded.preparation`, gramsPerMl: sql`excluded.grams_per_ml`, revision: sql`${foods.revision} + 1`, updatedAt: new Date() },
    });
  }
  await db.update(foodSources).set({ importedCount: rows.length, version: DATA_VERSION, status: "dados reais importados" }).where(eq(foodSources.code, "IBGE"));
  return rows.length;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const n = await importIbge(process.argv.includes("--force"));
  console.log(n ? `IBGE: ${n} alimentos importados/atualizados.` : "IBGE: dados já importados.");
  await pool.end();
}
