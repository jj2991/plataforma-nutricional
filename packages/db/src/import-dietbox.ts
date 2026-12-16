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
 * Fase 2 (pacientes): <pasta>/patients/<id>.json → paciente com cadastro incompleto, anamneses,
 *  avaliações físicas e planos (itens ligados pela descrição das refeições modelo).
 * Reexecutável: o que já foi importado (marcado com a etiqueta dietbox:<id>) é pulado.
 * Textos vindos do Dietbox são tratados só como dados.
 */
import "./env";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, isNull, sql } from "drizzle-orm";
import { normalize, uid, type MealCategory, type MealItem, type MealSlot, type NutrientProfile, type PlanDocument } from "@porcao/core";
import { db, pool } from "./client";
import { anamneses, appointments, assessments, foods, foodSources, mealTemplates, mealTemplateVersions, patients, users } from "./schema";
import { actorFromUser } from "./services/context";
import { createTemplate, type ItemInput } from "./services/library";
import { saveAnamnesis, saveAssessment } from "./services/patients";
import { createPlan, saveDraft } from "./services/plans";
import { schedule } from "./services/clinic";
import { dietPlans } from "./schema";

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


// ───── Fase 2: pacientes (um arquivo patients/<id>.json por paciente) ─────
export interface DietboxPatientFile {
  id: number;
  name: string;
  anamneses?: { id: string; date: string; description?: string | null }[];
  latestAnamnesis?: {
    anamnesisId?: string; dietaryRestriction?: string | null; activePathologies?: string[]; isConsumingAlcoholicDrinks?: boolean; isSmoking?: boolean;
    foodAllergies?: string | null; dietaryIntolerances?: string | null; dietaryAversions?: string | null; dietarySupplements?: string | null;
    medicines?: string | null; otherPathologies?: string | null; familyHistory?: string | null; physicalExercises?: string | null; exams?: string | null;
  } | null;
  assessments?: {
    date: string; type?: string | null; weight?: number | null; bmi?: number | null; bodyFatPercentage?: number | null;
    waist?: number | null; hip?: number | null; relaxedArm?: number | null; abdomen?: number | null; chest?: number | null;
    skinfolds?: Record<string, number | null> | { site: string; valueMm: number | null }[]; protocol?: string | null;
  }[];
  mealPlans?: {
    id: number; name?: string | null; active?: boolean; observation?: string | null;
    meals?: { name?: string | null; time?: string | null; description?: string | null; schedule?: string | null; observation?: string | null; items?: { description?: string | null; quantity?: number | null }[] }[] | string;
  }[];
}

const SKINFOLD_KEYS: Record<string, string> = {
  abdominal: "abdominal", triceps: "triceps", suprailiaca: "suprailiac", "axilar media": "midaxillary",
  subescapular: "subscapular", torax: "chest", peitoral: "chest", coxa: "thigh", biceps: "biceps", panturrilha: "calf", "panturrilha medial": "calf",
};
export function protocolFor(p?: string | null): string | null {
  const n = normalize(p ?? "");
  if (!n) return null;
  if (n.includes("7 pregas") || n.includes("7 dobras") || n.startsWith("7 p:")) return "JP7";
  if (n.includes("guedes")) return "GUEDES3";
  if (n.includes("durnin")) return "DURNIN4";
  if (n.includes("faulkner")) return "FAULKNER4";
  if (n.includes("petroski")) return "PETROSKI4";
  if (n.includes("3 pregas") || n.includes("3 dobras") || n.startsWith("3 p:")) return "JP3";
  if (n.includes("bioimped")) return "bioimpedancia";
  return null;
}
/** Sem fórmula escolhida no Dietbox e com as 7 dobras medidas: usa Jackson & Pollock 7 dobras (pedido do Jorge, 16/12). */
export function methodOrJP7(method: string | null, skinfolds: Record<string, number | null | undefined> | null | undefined): string | null {
  if (method) return method;
  const seven = ["chest", "midaxillary", "triceps", "subscapular", "abdominal", "suprailiac", "thigh"];
  return seven.every((k) => { const v = skinfolds?.[k]; return typeof v === "number" && v > 0; }) ? "JP7" : null;
}
/** Data do Dietbox (UTC) no dia de Brasília. */
export function brDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}
/** Tipo da refeição do plano pelo nome que o nutricionista deu no Dietbox. */
export function categoryByName(name: string): MealCategory {
  const n = normalize(name);
  if (n.includes("pre") && n.includes("treino")) return "pre_treino";
  if (n.includes("pos") && n.includes("treino")) return "pos_treino";
  if (n.includes("cafe")) return "cafe";
  if (n.includes("almoco")) return "almoco";
  if (n.includes("jantar")) return "jantar";
  if (n.includes("ceia")) return "ceia";
  if (n.includes("lanche")) return n.includes("manha") ? "lanche_manha" : "lanche_tarde";
  return "outro";
}
/** Campo de texto do Dietbox preenchido de verdade ("-", "não", vazio contam como vazio). */
const filled = (v?: string | null) => { const t = (v ?? "").trim().replace(/[,;.]+$/, ""); return t && !["-", "nao", "nenhum", "nenhuma"].includes(normalize(t)) ? t : null; };
const list = (v?: string | null) => (filled(v) ? filled(v)!.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : []);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Índice "descrição do item" → item já ligado ao alimento, a partir das refeições modelo importadas do Dietbox. */
async function descriptionIndex(ownerId: string) {
  const rows = await db
    .select({ items: mealTemplateVersions.items })
    .from(mealTemplates)
    .innerJoin(mealTemplateVersions, eq(mealTemplateVersions.id, mealTemplates.currentVersionId))
    .where(and(eq(mealTemplates.ownerId, ownerId), sql`exists (select 1 from unnest(${mealTemplates.tags}) t where t like 'dietbox:%')`));
  const idx = new Map<string, MealItem>();
  for (const r of rows) for (const it of r.items) if (it.note) {
    idx.set(normalize(it.note), it);
    for (const k of [looseKey(it.note), ...headKeys(it.note)]) if (!idx.has(k)) idx.set(k, it);
  }
  return idx;
}
/** Primeiro alimento da descrição ("Pão de forma integral (2 Fatias) OU …" → "pao de forma integral"), para ligar planos antigos. */
export function headKeys(desc: string) {
  const head = normalize(desc.split(/\(| OU | - /i)[0]).replace(/[^a-z/ ]+/g, " ").replace(/\s+/g, " ").trim();
  const first = head.split("/")[0].trim();
  return [...new Set([head, first])].filter((k) => k.length >= 4).map((k) => "^" + k);
}
/** Descrição sem quantidades: "Frango/Peixe (80 Gramas)" e "Frango/Peixe (130 Gramas)" são o mesmo alimento. */
export function looseKey(desc: string) {
  return "~" + normalize(desc).replace(/\([^)]*\)/g, " ").replace(/[0-9]+([.,][0-9]+)?/g, " ").replace(/[^a-z/]+/g, " ").trim();
}

export async function importDietboxPatient(file: string, username = process.env.DIETBOX_NUTRI_USERNAME || "ronicardoso") {
  const d = JSON.parse(readFileSync(file, "utf8")) as DietboxPatientFile;
  const nutri = await db.query.users.findFirst({ where: and(eq(users.username, username), eq(users.role, "nutritionist")) });
  if (!nutri) throw new Error(`Nutricionista "${username}" não encontrado`);
  const actor = (await actorFromUser(nutri.id))!;
  const ref = `dietbox:${d.id}`;
  const report = { name: d.name, status: "importado" as "importado" | "já existia", anamneses: 0, assessments: 0, plans: 0, unmatchedPlanItems: [] as string[] };

  const exists = await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.externalRef, ref)) });
  // Paciente criado só com o nome (pela agenda) e ainda sem histórico: completa agora.
  if (exists && !(await isEmptyStub(exists.id))) return { ...report, status: "já existia" as const, id: exists.id };
  const p = exists ?? (await ensurePatient(actor.nutritionistId, d.id, d.name));

  // Anamneses: o Dietbox devolve o texto livre de cada retorno; a mais recente tem alguns campos estruturados.
  const anam = [...(d.anamneses ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const a of anam) {
    const latest = d.latestAnamnesis?.anamnesisId === a.id ? d.latestAnamnesis : null;
    const extra = latest
      ? [
          latest.dietaryRestriction && normalize(latest.dietaryRestriction) !== "nao" ? `Restrição alimentar: ${latest.dietaryRestriction}` : null,
          filled(latest.familyHistory) ? `Histórico familiar: ${filled(latest.familyHistory)}` : null,
          filled(latest.exams) ? `Exames: ${filled(latest.exams)}` : null,
          latest.isConsumingAlcoholicDrinks ? "Consome bebida alcoólica" : null,
          latest.isSmoking ? "Fumante" : null,
        ].filter(Boolean)
      : [];
    const text = [a.description?.trim(), ...extra].filter(Boolean).join("\n");
    const data = latest
      ? {
          freeNotes: text,
          conditions: [...(latest.activePathologies ?? []), filled(latest.otherPathologies)].filter(Boolean).join(", "),
          medications: filled(latest.medicines) ?? "",
          supplements: filled(latest.dietarySupplements) ?? "",
          allergies: list(latest.foodAllergies), intolerances: list(latest.dietaryIntolerances), aversions: list(latest.dietaryAversions),
          exercise: filled(latest.physicalExercises) ? [{ modality: filled(latest.physicalExercises)!, frequencyPerWeek: null, durationMin: null, notes: "" }] : [],
        }
      : { freeNotes: text };
    await saveAnamnesis(actor, p.id, data, "Importada do Dietbox", a.date.slice(0, 10));
    report.anamneses++;
  }

  // Avaliações: altura vem do IMC (Dietbox não devolve a altura); %G do Dietbox fica guardado como "importado".
  for (const a of d.assessments ?? []) {
    const heightCm = a.weight && a.bmi ? round1(Math.sqrt(a.weight / a.bmi) * 100) : null;
    const skinfolds: Record<string, number> = {};
    const sf = Array.isArray(a.skinfolds) ? Object.fromEntries(a.skinfolds.map((x) => [x.site, x.valueMm])) : (a.skinfolds ?? {});
    for (const [k, v] of Object.entries(sf)) {
      const key = SKINFOLD_KEYS[normalize(k).replace(/\s+/g, " ").trim()];
      if (key && typeof v === "number") skinfolds[key] = v;
    }
    const circumferences: Record<string, { value?: number | null; right?: number | null }> = {};
    if (a.waist) circumferences.waist = { value: a.waist };
    if (a.hip) circumferences.hip = { value: a.hip };
    if (a.abdomen) circumferences.abdomen = { value: a.abdomen };
    if (a.chest) circumferences.chest = { value: a.chest };
    if (a.relaxedArm) circumferences.arm_relaxed = { right: a.relaxedArm };
    const method = methodOrJP7(protocolFor(a.protocol), skinfolds as Record<string, number | null>);
    const row = await saveAssessment(actor, p.id, {
      date: brDate(a.date), weightKg: a.weight ?? null, heightCm, circumferences, method, skinfolds,
      bioimpedance: method === "bioimpedancia" && a.bodyFatPercentage != null ? { bodyFatPct: a.bodyFatPercentage } : null,
      notes: a.type && a.type !== "Adulto" ? `Importada do Dietbox (${a.type})` : "Importada do Dietbox",
    });
    if (a.bodyFatPercentage != null) {
      const result = { ...(row.result ?? {}), imported: { bodyFatPct: a.bodyFatPercentage, protocol: a.protocol ?? null, source: "Dietbox" } };
      await db.update(assessments).set({ result }).where(eq(assessments.id, row.id));
    }
    report.assessments++;
  }

  // Planos: itens chegam sem alimento, só com descrição e quantidade; ligamos pela descrição das refeições modelo.
  const idx = await descriptionIndex(actor.nutritionistId);
  for (const mp of d.mealPlans ?? []) {
    if (!Array.isArray(mp.meals) || !mp.meals.length) continue;
    const slots: MealSlot[] = mp.meals.map((m, i) => {
      const items: MealItem[] = [];
      const loose: string[] = [];
      for (const it of m.items ?? []) {
        const desc = it.description?.trim();
        if (!desc) continue;
        const hit = [normalize(desc), looseKey(desc), ...headKeys(desc)].map((k) => idx.get(k)).find(Boolean);
        if (hit && it.quantity && it.quantity > 0) items.push({ ...structuredClone(hit), id: uid("it_"), quantity: it.quantity, unit: "g", measure: null, note: desc });
        else { loose.push(it.quantity ? `${desc} (${it.quantity} g)` : desc); report.unmatchedPlanItems.push(desc); }
      }
      const name = (m.name ?? m.description)?.trim() || `Refeição ${i + 1}`;
      const notes = [m.observation?.trim(), loose.length ? `Itens do Dietbox a conferir:\n${loose.join("\n")}` : null].filter(Boolean).join("\n\n") || null;
      const opt = { id: uid("op_"), name, items, notes: null };
      return { id: uid("sl_"), label: name, category: categoryByName(name), time: (m.time ?? m.schedule)?.slice(0, 5) || "", options: [opt], referenceOptionId: opt.id, notes };
    }).sort((a, b) => a.time.localeCompare(b.time));
    const doc: PlanDocument = { days: [{ id: uid("dy_"), name: "Todos os dias", weekdays: [], slots }], guidance: mp.observation ?? "", showNutrientsToPatient: false, waterGoalMl: 2500 };
    const plan = await createPlan(actor, p.id, mp.name?.trim() || "Plano do Dietbox");
    await saveDraft(actor, plan.id, doc, plan.draftRevision);
    report.plans++;
  }
  return { ...report, id: p.id };
}

const STUB_NOTE = "Trazido do Dietbox: completar nascimento, sexo, contato e CPF.";
async function ensurePatient(nutritionistId: string, dietboxId: number | string, name: string) {
  const ref = `dietbox:${dietboxId}`;
  const found = await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, nutritionistId), eq(patients.externalRef, ref)) });
  if (found) return found;
  const [p] = await db.insert(patients).values({ nutritionistId, fullName: name.trim(), externalRef: ref, notes: STUB_NOTE, consentDataAt: new Date() }).returning();
  return p;
}
async function isEmptyStub(patientId: string) {
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(anamneses).where(eq(anamneses.patientId, patientId));
  const [b] = await db.select({ n: sql<number>`count(*)::int` }).from(assessments).where(eq(assessments.patientId, patientId));
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(dietPlans).where(eq(dietPlans.patientId, patientId));
  return a.n + b.n + c.n === 0;
}

// ───── Fase 3: agenda (agenda.tsv: id, type, start, end, allDay, confirmed, patientId, nome/título) ─────
export async function importDietboxAgenda(file: string, username = process.env.DIETBOX_NUTRI_USERNAME || "ronicardoso") {
  const nutri = await db.query.users.findFirst({ where: and(eq(users.username, username), eq(users.role, "nutritionist")) });
  if (!nutri) throw new Error(`Nutricionista "${username}" não encontrado`);
  const actor = (await actorFromUser(nutri.id))!;
  const lines = readFileSync(file, "utf8").split("\n").slice(1).filter((l) => l.trim());
  const report = { created: 0, skipped: 0, newPatients: 0, failed: [] as string[] };
  for (const line of lines) {
    const [, type, start, end, , confirmed, dietboxPatientId, label] = line.split("\t");
    try {
      let patientId: string | null = null;
      if (dietboxPatientId) {
        const before = await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.externalRef, `dietbox:${dietboxPatientId}`)) });
        if (!before) report.newPatients++;
        patientId = (before ?? (await ensurePatient(actor.nutritionistId, dietboxPatientId, label))).id;
      }
      const kind = type === "consulta" && patientId ? "consulta" : type === "previsao_retorno" && patientId ? "previsao" : "livre";
      const startsAt = new Date(start.length === 10 ? `${start}T12:00:00-03:00` : start);
      const durationMin = end && end.length > 10 ? Math.round((new Date(end).getTime() - startsAt.getTime()) / 60000) : 60;
      const notes = kind === "livre" ? label.trim() : null;
      const dup = await db.query.appointments.findFirst({
        where: and(
          eq(appointments.nutritionistId, actor.nutritionistId), eq(appointments.kind, kind),
          kind === "previsao" ? sql`(${appointments.startsAt} at time zone 'America/Sao_Paulo')::date = ${start.slice(0, 10)}::date` : eq(appointments.startsAt, startsAt),
          patientId ? eq(appointments.patientId, patientId) : eq(appointments.notes, notes ?? ""),
        ),
      });
      if (dup) { report.skipped++; continue; }
      await schedule(actor, { kind, patientId, startsAt, durationMin, notes, status: confirmed === "1" ? "confirmada" : undefined });
      report.created++;
    } catch (e) {
      report.failed.push(`${start} ${type}: ${(e as Error).message}`);
    }
  }
  return report;
}

/**
 * Medidas copiadas da tela de antropometria do Dietbox (<pasta>/medidas-tela/<id>.json): a integração não traz
 * braço esquerdo, coxas, abdômen, altura etc. Completa a avaliação do mesmo dia e peso; se não houver, cria.
 * Reexecutável: na segunda vez só encontra as avaliações já completas.
 */
type ScreenAssessment = { anthId?: string; data: string; protocolo?: string; medidas: Record<string, number | null> };
const SCREEN_CIRC: Record<string, [string, "right" | "left" | "value"]> = {
  "braco relaxado d": ["arm_relaxed", "right"], "braco relaxado e": ["arm_relaxed", "left"],
  "braco contraido d": ["arm_flexed", "right"], "braco contraido e": ["arm_flexed", "left"],
  "antebraco d": ["forearm", "right"], "antebraco e": ["forearm", "left"], "punho d": ["wrist", "right"], "punho e": ["wrist", "left"],
  pescoco: ["neck", "value"], ombro: ["shoulder", "value"], peitoral: ["chest", "value"],
  cintura: ["waist", "value"], abdomen: ["abdomen", "value"], quadril: ["hip", "value"],
  "coxa d": ["thigh_medial", "right"], "coxa e": ["thigh_medial", "left"],
  "coxa proximal d": ["thigh_proximal", "right"], "coxa proximal e": ["thigh_proximal", "left"],
  "coxa distal d": ["thigh_distal", "right"], "coxa distal e": ["thigh_distal", "left"],
  "panturrilha d": ["calf", "right"], "panturrilha e": ["calf", "left"],
};
const SCREEN_NOTES = ["idade gestacional", "peso pre-gestacional", "primeiro dia da ultima menstruacao"];
export async function importDietboxScreenMeasures(dir: string, username = process.env.DIETBOX_NUTRI_USERNAME || "ronicardoso") {
  const nutri = await db.query.users.findFirst({ where: and(eq(users.username, username), eq(users.role, "nutritionist")) });
  if (!nutri) throw new Error(`Nutricionista "${username}" não encontrado`);
  const actor = (await actorFromUser(nutri.id))!;
  const report = { patients: 0, newPatients: 0, completed: 0, created: 0, unchanged: 0, unknownFields: [] as string[], failed: [] as string[] };
  const unknown = new Set<string>();
  for (const f of readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).sort()) {
    try {
      const d = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { id: number; name: string; avaliacoes: ScreenAssessment[] };
      const before = await db.query.patients.findFirst({ where: and(eq(patients.nutritionistId, actor.nutritionistId), eq(patients.externalRef, `dietbox:${d.id}`)) });
      const p = before ?? (await ensurePatient(actor.nutritionistId, d.id, d.name));
      if (!before) report.newPatients++;
      report.patients++;
      // inclui as apagadas: uma avaliação que o nutricionista (ou a limpeza de duplicadas) apagou não volta
      const existing = await db.select().from(assessments).where(eq(assessments.patientId, p.id));
      existing.sort((a, b) => Number(!!a.deletedAt) - Number(!!b.deletedAt)); // as ativas primeiro
      const used = new Set<string>();
      for (const a of d.avaliacoes ?? []) {
        const [dd, mm, yyyy] = a.data.split("/");
        const date = `${yyyy}-${mm}-${dd}`;
        const m = a.medidas ?? {};
        const weight = m["Peso (kg)"] ?? null;
        const circumferences: Record<string, { right?: number | null; left?: number | null; value?: number | null }> = {};
        const skinfolds: Record<string, number> = {};
        const notes: string[] = [];
        for (const [label, v] of Object.entries(m)) {
          if (v == null) continue;
          const n = normalize(label).replace(/\s+/g, " ").trim();
          if (n === "peso kg" || n === "altura m" || /^(altura|peso atual) .*em (metros|quilos)$/.test(n)) continue;
          if (label.includes("*")) { notes.push(`${label.split("*")[0].trim()}: ${String(v).replace(".", ",")}`); continue; }
          const c = SCREEN_CIRC[n];
          if (c) { circumferences[c[0]] = { ...(circumferences[c[0]] ?? {}), [c[1]]: v }; continue; }
          const sk = SKINFOLD_KEYS[n];
          if (sk) { skinfolds[sk] = v; continue; }
          if (SCREEN_NOTES.includes(n)) { notes.push(`${label}: ${String(v).replace(".", ",")}`); continue; }
          unknown.add(label);
        }
        const heightCm = m["Altura (m)"] ? round1(m["Altura (m)"] * 100) : null;
        const sameWeight = (e: (typeof existing)[number]) => !used.has(e.id) && (weight == null || Math.abs((e.weightKg ?? 0) - weight) < 0.05);
        // a integração às vezes grava a data um dia depois (fuso): aceita ±1 dia se não houver no mesmo dia
        const near = (e: (typeof existing)[number]) => Math.abs(new Date(e.date).getTime() - new Date(date).getTime()) <= 86400000;
        const match = existing.find((e) => sameWeight(e) && e.date === date) ?? existing.find((e) => sameWeight(e) && near(e) && !d.avaliacoes.some((x) => x.data === e.date.split("-").reverse().join("/")));
        const method = methodOrJP7(protocolFor(a.protocolo) ?? match?.method ?? null, { ...(match?.skinfolds ?? {}), ...skinfolds });
        if (match?.deletedAt) { used.add(match.id); report.unchanged++; continue; }
        if (match) {
          used.add(match.id);
          const circ = { ...(match.circumferences ?? {}) } as Record<string, { right?: number | null; left?: number | null; value?: number | null }>;
          for (const [k, v] of Object.entries(circumferences)) circ[k] = { ...(circ[k] ?? {}), ...v };
          const sf = { ...(match.skinfolds ?? {}), ...skinfolds };
          const note = [match.notes, ...notes.filter((x) => !match.notes?.includes(x))].filter(Boolean).join("\n") || null;
          const same = JSON.stringify(circ) === JSON.stringify(match.circumferences) && JSON.stringify(sf) === JSON.stringify(match.skinfolds)
            && (heightCm ?? match.heightCm) === match.heightCm && note === match.notes;
          if (same) { report.unchanged++; continue; }
          const imported = (match.result as Record<string, unknown> | null)?.imported;
          const row = await saveAssessment(actor, p.id, {
            editId: match.id, date, weightKg: match.weightKg, heightCm: heightCm ?? match.heightCm, circumferences: circ, method, skinfolds: sf,
            bioimpedance: match.bioimpedance ?? null, notes: note ?? undefined,
          });
          if (imported) await db.update(assessments).set({ result: { ...(row.result ?? {}), imported } }).where(eq(assessments.id, row.id));
          report.completed++;
        } else {
          await saveAssessment(actor, p.id, {
            date, weightKg: weight, heightCm, circumferences, method, skinfolds, bioimpedance: null,
            notes: ["Importada do Dietbox (tela)", ...notes].join("\n"),
          });
          report.created++;
        }
      }
    } catch (e) {
      report.failed.push(`${f}: ${(e as Error).message}`);
    }
  }
  report.unknownFields = [...unknown];
  return report;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  if (process.argv.includes("--medidas")) {
    const i = process.argv.indexOf("--medidas");
    const mdir = process.argv[i + 1];
    const r = await importDietboxScreenMeasures(mdir);
    console.log(`Medidas da tela: ${r.patients} pacientes (${r.newPatients} novos só com nome), ${r.completed} avaliações completadas, ${r.created} criadas, ${r.unchanged} já estavam completas, ${r.failed.length} com erro.`);
    if (r.unknownFields.length) console.log(`Campos sem lugar na plataforma: ${r.unknownFields.join(", ")}`);
    for (const f of r.failed) console.log(`  ${f}`);
    await pool.end();
    process.exit(0);
  }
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
  // Pacientes: um arquivo por paciente em <pasta>/patients/ (só os que o nutricionista pediu)
  const pdir = path.join(dir, "patients");
  const pats: unknown[] = [];
  if (existsSync(pdir)) {
    for (const f of readdirSync(pdir).filter((f) => f.endsWith(".json")).sort()) {
      try {
        const pr = await importDietboxPatient(path.join(pdir, f));
        pats.push(pr);
        console.log(`Paciente ${pr.status}: ${pr.anamneses} anamneses, ${pr.assessments} avaliações, ${pr.plans} planos (${f})`);
      } catch (e) {
        pats.push({ file: f, error: (e as Error).message });
        console.log(`  erro no paciente ${f}: ${(e as Error).message}`);
      }
    }
  }
  let agenda: unknown = null;
  if (existsSync(path.join(dir, "agenda.tsv"))) {
    const ag = await importDietboxAgenda(path.join(dir, "agenda.tsv"));
    agenda = ag;
    console.log(`Agenda: ${ag.created} agendamentos criados, ${ag.skipped} já existiam, ${ag.newPatients} pacientes novos só com o nome, ${ag.failed.length} com erro.`);
    for (const f of ag.failed) console.log(`  ${f}`);
  }
  writeFileSync(path.join(dir, "import-report.json"), JSON.stringify({ ...r, patients: pats, agenda }, null, 1));
  await pool.end();
}
