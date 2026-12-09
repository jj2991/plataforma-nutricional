/**
 * Importa a TACO 4ª ed. (NEPA/UNICAMP, 2011) e as medidas caseiras POF 2008-2009 (IBGE).
 * Dados: data/taco-foods.json e data/taco-household.json (ver docs/fontes-de-alimentos.md).
 * Reexecutável: atualiza por (fonte, id na tabela). Dietas existentes não mudam (snapshot).
 */
import "./env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { normalize, SYNONYMS, type NutrientProfile, type NutrientValue } from "@porcao/core";
import { db, pool } from "./client";
import { foods, foodSources } from "./schema";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const tacoData = JSON.parse(readFileSync(path.join(root, "data/taco-foods.json"), "utf8"));
const house = JSON.parse(readFileSync(path.join(root, "data/taco-household.json"), "utf8"));

const KEYS = ["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g", "sodium_mg", "calcium_mg", "iron_mg", "potassium_mg", "magnesium_mg", "zinc_mg", "vitamin_c_mg", "cholesterol_mg", "copper_mg", "manganese_mg", "phosphorus_mg", "niacin_mg", "pyridoxine_mg", "riboflavin_mg", "thiamine_mg", "retinol_mcg"] as const;
// Densidade aproximada para permitir ml (documentada): bebidas ≈ 1,0 g/ml; leite ≈ 1,03 g/ml.
function density(name: string, category: string): number | null {
  const n = normalize(name);
  if (n.startsWith("leite, de vaca") && !n.includes("po")) return 1.03;
  if (category.startsWith("Bebidas")) return 1.0;
  if (n.startsWith("suco") || n.startsWith("agua de coco") || n.startsWith("cafe, infusao")) return 1.0;
  return null;
}
function synonymsFor(name: string): string {
  const n = normalize(name);
  return SYNONYMS.filter((g) => g.some((t) => n.includes(normalize(t)))).flat().join(" ");
}

export async function importTaco() {
  await db.insert(foodSources).values([
    { code: "TACO", name: "TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. (NEPA/UNICAMP, 2011)", priority: 1, version: "4ª ed. 2011", status: "dados reais importados", license: "Reprodução permitida citando a fonte (texto da publicação)", url: "https://nepa.unicamp.br/publicacoes/tabela-taco-pdf/", notes: "Medidas caseiras: IBGE POF 2008-2009 (mapeamento de 204 alimentos)." },
    { code: "TBCA", name: "TBCA — Tabela Brasileira de Composição de Alimentos (USP/FoRC)", priority: 2, version: "7.x", status: "aguardando autorização", license: "Dados sob licença CC BY-NC-ND (sem uso comercial nem modificação): incorporar exige autorização da FoRC/USP", url: "https://www.tbca.net.br/" },
    { code: "IBGE", name: "IBGE — Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil (POF 2008-2009)", priority: 2, version: "2011", status: "dados reais importados", license: "Reuso permitido citando a fonte (IBGE)", url: "https://biblioteca.ibge.gov.br/visualizacao/livros/liv50002.pdf" },
    { code: "FATSECRET", name: "FatSecret Platform API (produtos de marca)", priority: 3, version: "API v4", status: "aguardando credencial", license: "Dados do Brasil exigem edição Premier (paga); Basic/Premier Free só EUA e exigem atribuição", url: "https://platform.fatsecret.com/api-editions" },
    { code: "ROTULO", name: "Cadastro próprio pelo rótulo", priority: 4, version: null, status: "disponível", license: "Dados do próprio nutricionista" },
  ]).onConflictDoUpdate({ target: foodSources.code, set: { status: sql`excluded.status`, notes: sql`excluded.notes`, license: sql`excluded.license` } });

  const measuresById = new Map<number, { label: string; grams: number; source: string }[]>();
  for (const h of house.foods) {
    measuresById.set(h.taco_id, h.measures.map((m: { measure: string; grams: number; source_description: string }) => ({ label: m.measure, grams: m.grams, source: `IBGE POF 2008-2009: ${m.source_description}` })));
  }
  let n = 0;
  for (const f of tacoData.foods) {
    const nutrients: NutrientProfile = {};
    for (const k of KEYS) nutrients[k] = (f.nutrients[k] ?? null) as NutrientValue;
    nutrients.vitamin_a_mcg = (f.nutrients.rae_mcg ?? null) as NutrientValue;
    const row = {
      sourceCode: "TACO",
      sourceRef: String(f.id),
      name: f.name,
      groupName: f.category,
      preparation: f.preparation ?? null,
      basisGrams: 100,
      gramsPerMl: density(f.name, f.category),
      nutrients,
      measures: measuresById.get(f.id) ?? [],
      searchText: normalize(`${f.name} ${f.category} ${synonymsFor(f.name)}`),
    };
    await db.insert(foods).values(row).onConflictDoUpdate({
      target: [foods.sourceCode, foods.sourceRef],
      set: { name: row.name, nutrients: row.nutrients, measures: row.measures, searchText: row.searchText, groupName: row.groupName, gramsPerMl: row.gramsPerMl, revision: sql`${foods.revision} + 1`, updatedAt: new Date() },
    });
    n++;
  }
  await db.update(foodSources).set({ importedCount: n }).where(sql`${foodSources.code} = 'TACO'`);
  return n;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const n = await importTaco();
  console.log(`TACO: ${n} alimentos importados/atualizados.`);
  await pool.end();
}
