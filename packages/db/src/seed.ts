/**
 * Dados FICTÍCIOS para desenvolvimento. Nunca use dados reais de pacientes aqui.
 * Login: nutri@porcao.dev / porcao123  ·  secretaria@porcao.dev / porcao123
 */
import "./env";
import { eq } from "drizzle-orm";
import { db, pool } from "./client";
import { foods, nutritionistSettings, users } from "./schema";
import { importTaco } from "./import-taco";
import { createUser } from "./services/auth";
import { actorFromUser } from "./services/context";
import * as library from "./services/library";
import * as clinic from "./services/clinic";
import * as foodsSvc from "./services/foods";

await importTaco();
const existing = await db.query.users.findFirst({ where: eq(users.email, "nutri@porcao.dev") });
if (existing) {
  console.log("Seed já aplicado (nutri@porcao.dev existe).");
} else {
  const u = await createUser({ email: "nutri@porcao.dev", name: "Dra. Helena Prado (fictícia)", role: "nutritionist", password: "porcao123" });
  await db.insert(nutritionistSettings).values({ userId: u.id, crn: "CRN-0 00000 (fictício)", publicSlug: "helena-prado", specialties: ["Nutrição esportiva"], bio: "Perfil fictício de demonstração." });
  await createUser({ email: "secretaria@porcao.dev", name: "Secretária (fictícia)", role: "secretary", password: "porcao123", nutritionistId: u.id, canSeeFinance: true });
  const n = (await actorFromUser(u.id))!;
  const t = async (ref: number) => (await db.query.foods.findFirst({ where: (f, { and }) => and(eq(f.sourceCode, "TACO"), eq(f.sourceRef, String(ref))) }))!.id;
  const iogurte = await foodsSvc.createLabelFood(n, { name: "Iogurte natural desnatado (exemplo)", brand: "Marca Exemplo", portionGrams: 170, portionLabel: "1 pote", nutrients: { energy_kcal: 70, protein_g: 7, carbohydrate_g: 10, lipids_g: 0 }, ingredients: ["leite desnatado", "fermento lácteo"], allergens: ["leite"] });
  await library.createTemplate(n, { name: "Café — iogurte, aveia e banana", category: "cafe", tags: ["rápido"], favorite: true }, [
    { foodId: iogurte.id, quantity: 1, unit: "porcao", measureLabel: "1 pote" }, { foodId: await t(7), quantity: 30, unit: "g" }, { foodId: await t(182), quantity: 80, unit: "g" },
  ]);
  await library.createTemplate(n, { name: "Jantar — batata-doce e tilápia", category: "jantar", tags: ["leve"] }, [
    { foodId: await t(88), quantity: 150, unit: "g" }, { foodId: (await db.query.foods.findFirst({ where: (f, { ilike }) => ilike(f.name, "Pescada, filé, frito") }))?.id ?? (await t(410)), quantity: 120, unit: "g" },
  ]);
  await clinic.createService(n, { name: "Consulta inicial", durationMin: 60, priceCents: 25000, modality: "presencial" });
  await clinic.createService(n, { name: "Retorno", durationMin: 40, priceCents: 15000, modality: "presencial" });
  await clinic.createQuestionnaire(n, "Pré-consulta padrão", [
    { id: "objetivo", label: "Qual seu principal objetivo?", type: "texto" },
    { id: "treinos", label: "Quantos treinos por semana?", type: "numero" },
    { id: "agua", label: "Quanta água bebe por dia?", type: "escolha", options: ["< 1 L", "1–2 L", "> 2 L"] },
  ]);
  console.log("Seed aplicado. Login: nutri@porcao.dev / porcao123");
}
await pool.end();
void foods;
