/**
 * Paciente de DEMONSTRAÇÃO (dados 100% fictícios): 3 consultas com 3 meses de intervalo,
 * avaliações JP7, metas por fórmula, 3 versões publicadas do plano e diário.
 * Login do paciente: paciente@porcao.dev / CPF 111.444.777-35
 */
import { and, eq } from "drizzle-orm";
import { addSlot, addDay, calculateEnergy, emptyPlan, newAdHocOption, offerAlternative, setReferenceOption, type MealItem, type PlanDocument } from "@porcao/core";
import { db } from "./client";
import { anamneses, appointments, assessments, files, foods, patients, photos, records, targets, users } from "./schema";
import { backfillConsultations } from "./services/consultations";
import { createUser } from "./services/auth";
import type { Actor } from "./services/context";
import * as patientsSvc from "./services/patients";
import * as plans from "./services/plans";
import * as library from "./services/library";
import * as foodsSvc from "./services/foods";
import * as diary from "./services/diary";

export const DEMO_PATIENT_EMAIL = "paciente@porcao.dev";

type Item = Omit<MealItem, "id">;

export async function seedDemoPatient(n: Actor) {
  const exists = await db.query.patients.findFirst({ where: eq(patients.email, DEMO_PATIENT_EMAIL) });
  if (exists) {
    // Ajuste de bancos antigos: a anamnese pertence à primeira consulta
    await db.update(records).set({ occurredAt: new Date("2026-06-08T14:00:00-03:00") }).where(and(eq(records.patientId, exists.id), eq(records.kind, "anamnese")));
    await seedDemoPhotos(n, exists.id);
    await fixDemoAnamnesis(n, exists.id);
    await seedDemoForecast(n, exists.id);
    return console.log("Paciente de demonstração já existe.");
  }

  // ── Alimentos (TACO) e produtos de rótulo fictícios ──
  const taco = async (ref: number) => (await db.query.foods.findFirst({ where: (f, { and }) => and(eq(f.sourceCode, "TACO"), eq(f.sourceRef, String(ref))) }))!.id;
  const whey = await foodsSvc.createLabelFood(n, { name: "Whey protein concentrado (exemplo)", brand: "Marca Exemplo", portionGrams: 30, portionLabel: "1 scoop", nutrients: { energy_kcal: 120, protein_g: 24, carbohydrate_g: 3, lipids_g: 1.5 }, ingredients: ["proteína concentrada do soro do leite"], allergens: ["leite"] });
  const creatina = await foodsSvc.createLabelFood(n, { name: "Creatina monohidratada (exemplo)", brand: "Marca Exemplo", portionGrams: 5, portionLabel: "1 dose", nutrients: { energy_kcal: 0, protein_g: 0, carbohydrate_g: 0, lipids_g: 0 }, ingredients: ["creatina monohidratada"], allergens: [] });
  const ids = {
    pao: await taco(52), queijo: await taco(461), ovo: await taco(488), aveia: await taco(7), arroz: await taco(3), feijao: await taco(561),
    frango: await taco(410), patinho: await taco(377), batataDoce: await taco(88), mandioca: await taco(129), brocolis: await taco(100), cenoura: await taco(109),
    alface: await taco(78), tomate: await taco(157), azeite: await taco(260), iogurte: await taco(449), banana: await taco(182), mamao: await taco(226),
    morango: await taco(239), pescada: await taco(307), cuscuz: await taco(533), whey: whey.id, creatina: creatina.id,
  };
  const g = async (k: keyof typeof ids, grams: number): Promise<Item> => { const [it] = await library.buildItems(n, [{ foodId: ids[k], quantity: grams, unit: "g" }]); const { id, ...rest } = it; return rest; };
  const un = async (k: keyof typeof ids, qty: number, label: string, grams: number): Promise<Item> => { const [it] = await library.buildItems(n, [{ foodId: ids[k], quantity: qty, unit: "unidade", measureLabel: label, measureGrams: grams }]); const { id, ...rest } = it; return rest; };
  const dose = async (k: "whey" | "creatina", qty = 1): Promise<Item> => { const [it] = await library.buildItems(n, [{ foodId: ids[k], quantity: qty, unit: "porcao" }]); const { id, ...rest } = it; return rest; };

  // ── Paciente e acesso ao app ──
  const p = await patientsSvc.createPatient(n, { fullName: "Lucas Martins (fictício)", birthDate: "12/04/1993", email: DEMO_PATIENT_EMAIL, mobile: "21 99999-0001", cpf: "111.444.777-35", sex: "M" });
  const u = await createUser({ email: DEMO_PATIENT_EMAIL, name: "Lucas Martins (fictício)", role: "patient", password: "porcao123", nutritionistId: n.nutritionistId });
  await db.update(patients).set({ userId: u.id }).where(eq(patients.id, p.id));
  const patientActor: Actor = { ...n, id: u.id, role: "patient", name: "Lucas Martins (fictício)", email: DEMO_PATIENT_EMAIL, patientId: p.id };

  await patientsSvc.saveAnamnesis(n, p.id, {
    objective: "Reduzir gordura corporal mantendo a massa muscular; melhorar o rendimento no treino.",
    exercise: [{ modality: "Musculação", frequencyPerWeek: 5, durationMin: 70, notes: "Treino à tarde" }, { modality: "Corrida", frequencyPerWeek: 2, durationMin: 30, notes: "Fim de semana" }],
    conditions: "Nenhuma relatada", medications: "Nenhum", bowel: { timesPerWeek: 7, notes: "" }, supplements: "Creatina 5 g/dia",
    allergies: [], intolerances: [], aversions: ["jiló"], freeNotes: "Trabalha sentado (escritório). Dorme ~6 h por noite. Belisca à noite.",
  });
  await db.update(records).set({ occurredAt: new Date("2026-06-08T14:00:00-03:00") }).where(and(eq(records.patientId, p.id), eq(records.kind, "anamnese")));

  // ── As 3 consultas ──
  const consultas = [
    {
      date: "2026-06-08", weight: 92.0, skin: { chest: 18, midaxillary: 22, triceps: 16, subscapular: 24, abdominal: 32, suprailiac: 26, thigh: 20 },
      circ: { waist: 98, abdomen: 102, hip: 106, arm: 37, thigh: 60 }, adjust: -500,
      note: "Primeira consulta. Objetivo: reduzir gordura. Déficit de 500 kcal, proteína 2,0 g/kg. Hidratação mínima de 3 L/dia e creatina diária.",
    },
    {
      date: "2026-09-08", weight: 88.6, skin: { chest: 14, midaxillary: 18, triceps: 13, subscapular: 20, abdominal: 26, suprailiac: 21, thigh: 17 },
      circ: { waist: 93, abdomen: 96, hip: 103, arm: 37.5, thigh: 59 }, adjust: -400,
      note: "Retorno 1: −3,4 kg e −3,6 pontos de gordura. Boa adesão de segunda a sexta; fim de semana mais livre. Proteína subiu para 2,2 g/kg e jantar ficou mais leve.",
    },
    {
      date: "2026-12-07", weight: 86.0, skin: { chest: 11, midaxillary: 14, triceps: 11, subscapular: 16, abdominal: 20, suprailiac: 16, thigh: 14 },
      circ: { waist: 88.5, abdomen: 91, hip: 101, arm: 38.5, thigh: 58.5 }, adjust: -200,
      note: "Retorno 2: −6 kg desde o início, massa magra preservada (+1,6 kg). Fase de recomposição: déficit menor e carboidrato concentrado no pré e pós-treino.",
    },
  ];

  const plan = await plans.createPlan(n, p.id, "Plano alimentar");
  let revision = plan.draftRevision;
  for (const [i, c] of consultas.entries()) {
    const when = new Date(`${c.date}T14:00:00-03:00`);
    await db.insert(appointments).values({ nutritionistId: n.nutritionistId, patientId: p.id, kind: i === 0 ? "consulta" : "retorno", startsAt: when, endsAt: new Date(when.getTime() + 60 * 60000), modality: "presencial", status: "realizada", notes: i === 0 ? "Consulta inicial" : `Retorno ${i}` }).returning();
    const a = await patientsSvc.saveAssessment(n, p.id, {
      date: c.date, weightKg: c.weight, heightCm: 178, method: "JP7", skinfolds: c.skin, sharedWithPatient: true,
      circumferences: { waist: { value: c.circ.waist }, abdomen: { value: c.circ.abdomen }, hip: { value: c.circ.hip }, arm_flexed: { right: c.circ.arm, left: c.circ.arm - 0.5 }, thigh_medial: { right: c.circ.thigh, left: c.circ.thigh - 0.5 } },
    });
    await db.update(assessments).set({ createdAt: when }).where(eq(assessments.id, a.id));
    const age = 33;
    const energy = calculateEnergy("mifflin_st_jeor", { sex: "M", ageYears: age, weightKg: c.weight, heightCm: 178 }, { activityLevel: "pouca", adjustmentKcal: c.adjust });
    const t = await patientsSvc.saveTarget(n, p.id, energy, { energyKcal: energy.targetKcal, referenceWeightKg: c.weight, referenceWeightDate: c.date, referenceWeightNote: "peso atual", macros: { protein_g: { mode: "g_per_kg", value: i === 0 ? 2.0 : 2.2 }, lipids_g: { mode: "g_per_kg", value: 0.8 } } });
    await db.update(targets).set({ createdAt: when }).where(eq(targets.id, t.id));
    await db.insert(records).values({ patientId: p.id, kind: "evolucao", title: i === 0 ? "Consulta inicial" : `Retorno ${i}`, content: c.note, private: false, data: {}, occurredAt: when, authorId: n.id });

    const doc = await buildPlan(i, { g, un, dose });
    const cur = await plans.getPlan(n, plan.id);
    const saved = await plans.saveDraft(n, plan.id, doc, cur.draftRevision);
    revision = saved.revision;
    await plans.publish(n, plan.id, { idempotencyKey: `demo-v${i + 1}`, expectedRevision: revision, validFrom: c.date });
  }

  // ── Diário, água e mensagens (fictícios) ──
  const entries = [
    ["2026-06-15", "08:10", "Café da manhã", "Pão com ovos e queijo, tudo certo."],
    ["2026-07-02", "21:30", null, "Saí do plano: pizza com amigos (2 fatias)."],
    ["2026-09-20", "12:15", "Almoço", "Almoço completo, comi tudo."],
    ["2026-12-03", "17:05", "Lanche da tarde", "Iogurte com whey e morango antes do treino."],
  ] as const;
  for (const [date, time, slotLabel, text] of entries) {
    await diary.createEntry(patientActor, p.id, { date, time, slotLabel, offPlan: !slotLabel, text, hunger: 3, satiety: 4 });
  }
  await diary.sendMessage(n, p.id, "Lucas, seu novo plano já está no app. Qualquer dúvida sobre as trocas, me chama por aqui!");
  await diary.sendMessage(patientActor, p.id, "Show, Roni! Já vi as opções do pré-treino. Obrigado!");
  await seedDemoPhotos(n, p.id);
  await fixDemoAnamnesis(n, p.id);
  await seedDemoForecast(n, p.id);
  await backfillConsultations(p.id);
  console.log("Paciente de demonstração criado: paciente@porcao.dev / CPF 111.444.777-35");
  void users; void foods;
}

/**
 * Fotos de antes e depois do paciente fictício: ilustrações (SVG) servidas de
 * apps/web/public/demo, sem pessoa real. Idempotente.
 */
async function seedDemoPhotos(n: Actor, patientId: string) {
  const has = await db.query.photos.findFirst({ where: eq(photos.patientId, patientId) });
  if (has) return;
  const fotos = [
    { key: "public:/demo/lucas-antes.svg", name: "lucas-antes.svg", takenOn: "2026-06-08" },
    { key: "public:/demo/lucas-depois.svg", name: "lucas-depois.svg", takenOn: "2026-12-07" },
  ];
  for (const f of fotos) {
    const [file] = await db.insert(files).values({ ownerNutritionistId: n.id, patientId, storageKey: f.key, mime: "image/svg+xml", size: 0, originalName: f.name, uploadedBy: n.id, sharedWithPatient: true }).returning();
    const a = await db.query.assessments.findFirst({ where: and(eq(assessments.patientId, patientId), eq(assessments.date, f.takenOn)) });
    await db.insert(photos).values({ patientId, fileId: file.id, position: "frente", takenOn: f.takenOn, consent: true, assessmentId: a?.id ?? null });
  }
  await db.update(patients).set({ consentPhotosAt: new Date("2026-06-08T14:00:00-03:00") }).where(eq(patients.id, patientId));
}

type FoodKey = "pao" | "queijo" | "ovo" | "aveia" | "arroz" | "feijao" | "frango" | "patinho" | "batataDoce" | "mandioca" | "brocolis" | "cenoura" | "alface" | "tomate" | "azeite" | "iogurte" | "banana" | "mamao" | "morango" | "pescada" | "cuscuz";
type Builders = {
  g: (k: FoodKey, grams: number) => Promise<Item>;
  un: (k: FoodKey, qty: number, label: string, grams: number) => Promise<Item>;
  dose: (k: "whey" | "creatina", qty?: number) => Promise<Item>;
};

/** Três versões do plano: emagrecimento → ajuste de proteína → recomposição com pré-treino. */
async function buildPlan(v: number, b: Builders): Promise<PlanDocument> {
  const { g, un, dose } = b;
  let doc = emptyPlan();
  doc.waterGoalMl = 3000;
  doc.showNutrientsToPatient = true;
  doc.guidance = [
    "Hidratação: no mínimo 3 litros de água por dia (1 L até 12h, 1 L até 18h e 1 L até 1 hora antes de dormir).",
    "Bebidas zero calorias (água com gás, chá gelado zero, refrigerante zero) podem acompanhar as refeições.",
    "Carnes e peixes: pesar depois de prontos. Batatas: pesar cozidas.",
    "Use temperos naturais à vontade: açafrão, páprica, mostarda, pimentas, lemon pepper, chimichurri.",
    "Folhas e legumes crus (alface, tomate, pepino, abobrinha) são livres no almoço e no jantar.",
  ].join("\n");
  const day = addDay(doc, v === 2 ? "Dia de treino" : "Todos os dias");
  doc = day.doc;
  const slot = async (label: string, category: Parameters<typeof addSlot>[2], time: string, options: { name: string; items: Item[]; notes?: string }[], notes?: string) => {
    const r = addSlot(doc, day.dayId, category, time, label);
    doc = r.doc;
    for (const [i, o] of options.entries()) {
      const opt = newAdHocOption(o.name, o.items);
      opt.notes = o.notes ?? null;
      doc = offerAlternative(doc, day.dayId, r.slotId, opt);
      if (i === 0) doc = setReferenceOption(doc, day.dayId, r.slotId, opt.id);
    }
    if (notes) doc = { ...doc, days: doc.days.map((d) => ({ ...d, slots: d.slots.map((s) => (s.id === r.slotId ? { ...s, notes } : s)) })) };
  };

  await slot("Suplementação", "outro", "07:00", [{ name: "Creatina", items: [await dose("creatina")], notes: "Todos os dias, inclusive fim de semana. Pode tomar depois de qualquer refeição; de preferência após o pós-treino." }]);
  const ovos = v === 0 ? 3 : 4;
  await slot("Café da manhã", "cafe", "08:00", [
    { name: "Pão com ovos, queijo e fruta", items: [await un("pao", 2, "fatia", 25), await g("queijo", 30), await un("ovo", ovos, "unidade", 50), await g("banana", 100)] },
    { name: "Crepioca de aveia", items: [await g("aveia", 30), await un("ovo", ovos, "unidade", 50), await g("queijo", 20)], notes: "Misture ovo e aveia e faça na frigideira em fogo baixo." },
    { name: "Cuscuz com ovos", items: [await g("cuscuz", 80), await un("ovo", ovos, "unidade", 50)] },
  ]);
  const carb = [150, 140, 170][v];
  const prot = [150, 190, 170][v];
  await slot("Almoço", "almoco", "12:00", [
    { name: "Arroz, feijão e frango", items: [await g("arroz", carb), await g("feijao", 80), await g("frango", prot), await g("brocolis", 60), await g("cenoura", 40), await g("alface", 30), await g("tomate", 50), await g("azeite", 10)] },
    { name: "Batata-doce e patinho", items: [await g("batataDoce", Math.round(carb * 1.6)), await g("patinho", Math.round(prot * 0.75)), await g("brocolis", 60), await g("alface", 30), await g("azeite", 5)] },
    { name: "Mandioca e peixe", items: [await g("mandioca", carb), await g("pescada", prot + 40), await g("cenoura", 40), await g("tomate", 50), await g("azeite", 5)] },
  ]);
  if (v === 2) {
    await slot("Pré-treino", "pre_treino", "16:00", [
      { name: "Banana com aveia", items: [await g("banana", 100), await g("aveia", 30)] },
      { name: "Pão com mamão", items: [await un("pao", 1, "fatia", 25), await g("mamao", 150)] },
    ]);
  }
  await slot(v === 2 ? "Pós-treino" : "Lanche da tarde", v === 2 ? "pos_treino" : "lanche_tarde", v === 2 ? "18:30" : "17:00", [
    { name: "Iogurte com whey e fruta", items: [await g("iogurte", 170), await dose("whey"), await g("morango", 110), ...(v === 0 ? [await g("aveia", 20)] : [])] },
    { name: "Vitamina de mamão com whey", items: [await g("mamao", 150), await dose("whey"), await g("aveia", 20)] },
  ]);
  const jCarb = [120, 100, 140][v];
  await slot("Jantar", "jantar", "21:00", [
    { name: "Arroz e frango", items: [await g("arroz", jCarb), await g("feijao", 60), await g("frango", prot), await g("brocolis", 60), await g("alface", 30), await g("azeite", 10)] },
    { name: "Omelete com batata-doce", items: [await un("ovo", 4, "unidade", 50), await g("batataDoce", Math.round(jCarb * 1.6)), await g("tomate", 50)] },
  ], v === 1 ? "Jantar mais leve: se sentir fome, aumente as folhas e legumes." : undefined);
  return doc;
}

/** Anamnese do paciente fictício: a inicial em 08/06 e uma revisão no Retorno 2 (07/12). Idempotente. */
async function fixDemoAnamnesis(n: Actor, patientId: string) {
  const list = await db.select().from(anamneses).where(eq(anamneses.patientId, patientId));
  if (list.length !== 1) return;
  const first = list[0];
  await db.update(anamneses).set({ createdAt: new Date("2026-06-08T14:00:00-03:00") }).where(eq(anamneses.id, first.id));
  await patientsSvc.saveAnamnesis(n, patientId, {
    ...first.data,
    exercise: [{ modality: "Musculação", frequencyPerWeek: 6, durationMin: 70, notes: "Treino à tarde" }, { modality: "Corrida", frequencyPerWeek: 2, durationMin: 35, notes: "Fim de semana" }],
    supplements: "Creatina 5 g/dia; whey protein no pós-treino",
    freeNotes: "Dorme ~7 h por noite. Parou de beliscar à noite. Fim de semana ainda mais livre.",
  }, "Treina 6x/semana; whey no pós-treino; sono melhorou", "2026-12-07");
}

/** Previsão de retorno do paciente fictício: 3 meses depois do Retorno 2. Idempotente. */
async function seedDemoForecast(n: Actor, patientId: string) {
  const has = await db.query.appointments.findFirst({ where: and(eq(appointments.patientId, patientId), eq(appointments.kind, "previsao")) });
  if (has) return;
  const at = new Date("2027-03-08T12:00:00-03:00");
  await db.insert(appointments).values({ nutritionistId: n.nutritionistId, patientId, kind: "previsao", allDay: true, startsAt: at, endsAt: at, status: "agendada", modality: "presencial", notes: "Mandar mensagem na semana" });
}
