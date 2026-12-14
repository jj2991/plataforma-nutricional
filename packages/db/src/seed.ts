/**
 * Dados FICTÍCIOS para desenvolvimento. Nunca use dados reais de pacientes aqui.
 * Nutricionista: usuário "ronicardoso" (senha definida pelo Jorge; aqui só o hash scrypt).
 * Fictícios: secretaria@porcao.dev / porcao123 · paciente@porcao.dev / CPF 111.444.777-35
 */
import "./env";
import { eq } from "drizzle-orm";
import { db, pool } from "./client";
import { foods, nutritionistSettings, sessions, users } from "./schema";
import { importTaco } from "./import-taco";
import { importIbge } from "./import-ibge";
import { createUser } from "./services/auth";
import { actorFromUser } from "./services/context";
import * as library from "./services/library";
import * as clinic from "./services/clinic";
import * as foodsSvc from "./services/foods";
import { seedDemoPatient } from "./seed-demo";
import { backfillConsultations } from "./services/consultations";

await importTaco();
console.log(`IBGE: ${(await importIbge()) || "já importado"}`);
const existing = await db.query.users.findFirst({ where: eq(users.email, "nutri@porcao.dev") });
if (existing) {
  console.log("Seed já aplicado (nutri@porcao.dev existe).");
} else {
  const u = await createUser({ email: "nutri@porcao.dev", name: "Roni Cardoso", role: "nutritionist" });
  await db.insert(nutritionistSettings).values({ userId: u.id, crn: "CRN a informar", publicSlug: "roni-cardoso", specialties: ["Nutrição esportiva", "Emagrecimento e hipertrofia"], bio: "Nutricionista esportivo no Rio de Janeiro." });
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
  console.log("Seed aplicado.");
}
// Nome do profissional (atualiza bancos criados antes da troca)
let nutri = (await db.query.users.findFirst({ where: eq(users.email, "nutri@porcao.dev") }))!;
// Login por usuário. Só é aplicado uma vez: se a senha for trocada depois pelo sistema, o deploy não a sobrescreve.
// Para trocar aqui, gere um novo hash: npx tsx -e "import('./src/services/security').then(m=>console.log(m.hashPassword('NOVA')))"
const NUTRI_USERNAME = "ronicardoso";
const NUTRI_PASSWORD_HASH = "scrypt$Ho/hvjrrtU+v3eSmZajKtg==$jZTHAbTopIf/DMd6J6LyPxVXFPBFObha//CtJnAnWSiM4zLOBBnRVOCdCxs0X0sOudparGTqd3l32xn8MKHKcA==";
if (!nutri.username) {
  await db.update(users).set({ username: NUTRI_USERNAME, passwordHash: NUTRI_PASSWORD_HASH }).where(eq(users.id, nutri.id));
  nutri = { ...nutri, username: NUTRI_USERNAME };
}
if (nutri.name !== "Roni Cardoso") {
  await db.update(users).set({ name: "Roni Cardoso" }).where(eq(users.id, nutri.id));
  await db.update(nutritionistSettings).set({ crn: "CRN a informar", publicSlug: "roni-cardoso", specialties: ["Nutrição esportiva", "Emagrecimento e hipertrofia"], bio: "Nutricionista esportivo no Rio de Janeiro." }).where(eq(nutritionistSettings.userId, nutri.id));
}
await seedDemoPatient((await actorFromUser(nutri.id))!);

// Logins de demonstração (senha pública no repositório). No site publicado eles ficam DESLIGADOS,
// porque o banco de produção recebe pacientes reais. Para religar numa demo: DEMO_LOGINS=1.
const DEMO_EMAILS = ["secretaria@porcao.dev", "paciente@porcao.dev"];
const isProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
const demoOn = !isProduction || process.env.DEMO_LOGINS === "1";
for (const email of DEMO_EMAILS) {
  const u = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!u || u.active === demoOn) continue;
  await db.update(users).set({ active: demoOn }).where(eq(users.id, u.id));
  if (!demoOn) await db.delete(sessions).where(eq(sessions.userId, u.id));
  console.log(`Login de demonstração ${email}: ${demoOn ? "ligado" : "desligado"}.`);
}
const novas = await backfillConsultations();
if (novas) console.log(`Consultas criadas a partir do histórico: ${novas}`);
await pool.end();
void foods;
