import { describe, expect, it } from "vitest";
import { defaultItemNote, itemText, setItemNote, setOptionItems, emptyPlan, addDay, addSlot, newAdHocOption, replaceReference, type MealItem } from "../src";

const item: MealItem = {
  id: "it_1", quantity: 50, unit: "g",
  food: { foodId: "f1", name: "Batata, inglesa, cozida", source: "TACO", basisGrams: 100, nutrients: { energy_kcal: 52, protein_g: 1.2, carbohydrate_g: 11.9, lipids_g: 0 } as never },
};

describe("descrição para o paciente", () => {
  it("gera o texto padrão com nome curto e quantidade", () => {
    expect(defaultItemNote(item)).toBe("Batata inglesa cozida (50 gramas)");
  });
  it("paciente lê a descrição quando existe; senão nome + quantidade", () => {
    expect(itemText(item)).toEqual({ text: "Batata, inglesa, cozida", quantity: "50 g" });
    expect(itemText({ ...item, note: "Batata (50 g) OU Aipim (40 g)" })).toEqual({ text: "Batata (50 g) OU Aipim (40 g)", quantity: null });
  });
  it("editar descrição e itens no plano não mexe nas quantidades dos outros itens", () => {
    let { doc, dayId } = addDay(emptyPlan(), "Dia");
    const s = addSlot(doc, dayId, "almoco", "12:00"); doc = s.doc;
    const o = newAdHocOption("Almoço", [item]);
    doc = replaceReference(doc, dayId, s.slotId, o);
    const itId = doc.days[0].slots[0].options[0].items[0].id;
    doc = setItemNote(doc, dayId, s.slotId, o.id, itId, "Batata (50 g) OU Aipim (40 g)");
    expect(doc.days[0].slots[0].options[0].items[0].note).toBe("Batata (50 g) OU Aipim (40 g)");
    doc = setOptionItems(doc, dayId, s.slotId, o.id, [{ ...item, quantity: 80 }], "Almoço 2");
    expect(doc.days[0].slots[0].options[0].items[0].quantity).toBe(80);
    expect(doc.days[0].slots[0].options[0].name).toBe("Almoço 2");
  });
});

import { appendDayFrom, replaceDaySlots } from "../src";
describe("cardápio da biblioteca no plano", () => {
  it("adiciona como novo dia e substitui as refeições com ids novos", () => {
    let src = addDay(emptyPlan(), "Modelo"); const sd = src.dayId; src = { ...src, doc: addSlot(src.doc, sd, "cafe", "07:00").doc };
    const tpl = src.doc.days[0];
    const base = addDay(emptyPlan(), "Dia de treino");
    const a = appendDayFrom(base.doc, tpl, "Cardápio X");
    expect(a.doc.days).toHaveLength(2);
    expect(a.doc.days[1].name).toBe("Cardápio X");
    expect(a.doc.days[1].slots[0].id).not.toBe(tpl.slots[0].id);
    const r = replaceDaySlots(base.doc, base.dayId, tpl);
    expect(r.days[0].name).toBe("Dia de treino");
    expect(r.days[0].slots).toHaveLength(1);
    expect(r.days[0].slots[0].id).not.toBe(tpl.slots[0].id);
  });
});
