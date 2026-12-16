import { describe, expect, it } from "vitest";
import { computeDay, computeItems, referenceOption, setMealFromTemplate, offerAlternative, optionFromTemplate, setItemQuantity, addDay, addSlot } from "@porcao/core";
import { nutritionist, taco } from "./helpers";
import * as library from "../src/services/library";
import * as foodsSvc from "../src/services/foods";
import * as patientsSvc from "../src/services/patients";
import * as plans from "../src/services/plans";
import * as diary from "../src/services/diary";
import * as clinic from "../src/services/clinic";
import { actorFromUser } from "../src/services/context";

describe("serviços com banco real", () => {
  it("busca TACO sem acento, por sinônimo e por nutriente, TACO primeiro", async () => {
    const n = await nutritionist();
    const r = await foodsSvc.searchFoods(n, { q: "feijao carioca cozido" });
    expect(r[0].name).toBe("Feijão, carioca, cozido");
    const s = await foodsSvc.searchFoods(n, { q: "aipim" });
    expect(s.some((f) => f.name.toLowerCase().includes("mandioca"))).toBe(true);
    const p = await foodsSvc.searchFoods(n, { nutrient: "protein_g", min: 30, q: "frango" });
    expect(p.every((f) => Number(f.nutrients.protein_g) >= 30)).toBe(true);
  });

  it("cadastro por rótulo é privado do nutricionista e usável na hora", async () => {
    const n = await nutritionist();
    const outro = await nutritionist();
    const w = await foodsSvc.createLabelFood(n, { name: "Whey Teste", brand: "Marca", portionGrams: 30, portionLabel: "1 scoop", nutrients: { energy_kcal: 120, protein_g: 24, carbohydrate_g: 3, lipids_g: 1.5 }, allergens: ["leite"] });
    expect((await foodsSvc.searchFoods(n, { q: "whey teste" })).length).toBe(1);
    expect((await foodsSvc.searchFoods(outro, { q: "whey teste" })).length).toBe(0);
    const items = await library.buildItems(n, [{ foodId: w.id, quantity: 1, unit: "porcao", measureLabel: "1 scoop" }]);
    expect(computeItems(items).protein_g.value).toBe(24);
  });

  it("biblioteca versionada: plano guarda snapshot; editar o modelo não muda o plano publicado", async () => {
    const n = await nutritionist();
    const [arroz, feijao, frango] = await Promise.all([taco(3), taco(561), taco(410)]);
    const A = await library.createTemplate(n, { name: "Almoço A", category: "almoco" }, [
      { foodId: arroz.id, quantity: 100, unit: "g" }, { foodId: feijao.id, quantity: 80, unit: "g" }, { foodId: frango.id, quantity: 120, unit: "g" },
    ]);
    const p = await patientsSvc.createPatient(n, { fullName: "Paciente Teste", birthDate: "01/02/1990", email: `p${Date.now()}@ex.com`, mobile: "11987654321", cpf: "529.982.247-25", sex: "M" });
    const plan = await plans.createPlan(n, p.id, "Plano 1");
    let doc = plan.draft;
    const d = addDay(doc, "Treino"); doc = d.doc;
    const s = addSlot(doc, d.dayId, "almoco", "12:00"); doc = s.doc;
    doc = setMealFromTemplate(doc, d.dayId, s.slotId, A.name, A.currentVersion as never);
    const saved = await plans.saveDraft(n, plan.id, doc, 0);
    await expect(plans.saveDraft(n, plan.id, doc, 0)).rejects.toThrow(/outra janela/);
    const pub1 = await plans.publish(n, plan.id, { idempotencyKey: "k1", expectedRevision: saved.revision });
    const pub2 = await plans.publish(n, plan.id, { idempotencyKey: "k1", expectedRevision: saved.revision });
    expect(pub2.duplicate).toBe(true);
    expect(pub2.version.id).toBe(pub1.version.id);
    // edita o modelo: arroz 200 g
    const v2 = await library.updateTemplateItems(n, A.id, [
      { foodId: arroz.id, quantity: 200, unit: "g" }, { foodId: feijao.id, quantity: 80, unit: "g" }, { foodId: frango.id, quantity: 120, unit: "g" },
    ]);
    expect(v2.versionNumber).toBe(2);
    const published = await plans.getVersion(n, pub1.version.id);
    const ref = referenceOption(published.document.days[0].slots[0])!;
    expect(ref.items[0].quantity).toBe(100);
    expect(published.totalsByDay[d.dayId].energy_kcal.value).toBeCloseTo(379.6, 6);
    // atualizar a base de alimentos também não altera
    await foodsSvc.updateFoodNutrients(n, frango.id, { energy_kcal: 999 } as never).catch(() => null);
    const again = await plans.getVersion(n, pub1.version.id);
    expect(computeDay(again.document.days[0]).energy_kcal.value).toBeCloseTo(379.6, 6);
  });

  it("CPF criptografado, mascarado e auditado; duplicidade bloqueada", async () => {
    const n = await nutritionist();
    const p = await patientsSvc.createPatient(n, { fullName: "Maria Teste", birthDate: "1992-03-04", email: `m${Date.now()}@ex.com`, mobile: "(21) 99876-5432", cpf: "39053344705", sex: "F" });
    expect(p.cpfMasked).toBe("***.533.447-**");
    await expect(patientsSvc.createPatient(n, { fullName: "Outra Pessoa", birthDate: "1992-03-04", email: `o${Date.now()}@ex.com`, mobile: "21998765432", cpf: "390.533.447-05", sex: "F" })).rejects.toThrow(/CPF/);
    expect(await patientsSvc.revealCpf(n, p.id)).toBe("39053344705");
    const outro = await nutritionist();
    await expect(patientsSvc.getPatient(outro, p.id)).rejects.toThrow(/negado/);
  });

  it("diário fica ligado à versão vigente na data, mesmo após revisão", async () => {
    const n = await nutritionist();
    const arroz = await taco(3);
    const A = await library.createTemplate(n, { name: "Almoço", category: "almoco" }, [{ foodId: arroz.id, quantity: 100, unit: "g" }]);
    const email = `j${Date.now()}@ex.com`;
    const p = await patientsSvc.createPatient(n, { fullName: "Joao Diario", birthDate: "1990-01-01", email, mobile: "11987654321", cpf: "15350946056", sex: "M" });
    await patientsSvc.invitePatient(n, p.id);
    // Login do paciente: e-mail do cadastro + CPF (desde 14/12)
    const { login } = await import("../src/services/auth");
    const pa = (await login(email, "153.509.460-56"))!.actor;
    const plan = await plans.createPlan(n, p.id, "P");
    let doc = plan.draft; const d = addDay(doc, "Dia"); doc = d.doc; const s = addSlot(doc, d.dayId, "almoco", "12:00"); doc = s.doc;
    doc = setMealFromTemplate(doc, d.dayId, s.slotId, "Almoço", A.currentVersion as never);
    let r = await plans.saveDraft(n, plan.id, doc, 0);
    const v1 = await plans.publish(n, plan.id, { idempotencyKey: "a", expectedRevision: r.revision, validFrom: "2026-01-01" });
    const e = await diary.createEntry(pa, p.id, { date: "2026-01-10", time: "12:10", slotId: s.slotId, text: "Comi tudo" });
    expect(e.planVersionId).toBe(v1.version.id);
    const c = await diary.commentEntry(n, e.id, "Ótimo!");
    expect(c.entryId).toBe(e.id);
    r = await plans.saveDraft(n, plan.id, doc, r.revision);
    const v2 = await plans.publish(n, plan.id, { idempotencyKey: "b", expectedRevision: r.revision, validFrom: "2026-02-01" });
    const entries = await diary.listEntries(pa, p.id);
    expect(entries[0].planVersionId).toBe(v1.version.id);
    expect(entries[0].comments[0].text).toBe("Ótimo!");
    expect((await plans.currentPublished(pa, p.id, "2026-02-02"))!.id).toBe(v2.version.id);
    expect((await plans.currentPublished(pa, p.id, "2026-01-15"))!.id).toBe(v1.version.id);
    // paciente não acessa prontuário clínico de outro paciente nem notas privadas
    await patientsSvc.addRecord(n, p.id, { kind: "nota", title: "Privada", private: true });
    await patientsSvc.addRecord(n, p.id, { kind: "orientacao", title: "Compartilhada", private: false });
    const tl = await patientsSvc.timeline(pa, p.id);
    expect(tl.map((x) => x.title)).toContain("Compartilhada");
    expect(tl.map((x) => x.title)).not.toContain("Privada");
  });

  it("agenda impede dupla reserva", async () => {
    const n = await nutritionist();
    const t = new Date("2027-03-10T13:00:00Z");
    await clinic.schedule(n, { kind: "livre", notes: "Paciente novo", startsAt: t, durationMin: 60 });
    await expect(clinic.schedule(n, { kind: "livre", notes: "Paciente novo", startsAt: new Date("2027-03-10T13:30:00Z"), durationMin: 30 })).rejects.toThrow(/ocupado/);
    await clinic.schedule(n, { kind: "livre", notes: "Paciente novo", startsAt: new Date("2027-03-10T14:00:00Z"), durationMin: 30 });
  });
});
