import { describe, expect, it } from "vitest";
import { isValidCpf, maskCpf, normalizeMobile, ageOn, patientSchema, checkItems, filterLibrary, diffItems, siblings, type MealTemplateSummary, shoppingList, emptyPlan, addDay, addSlot, setMealFromTemplate, offerAlternative, optionFromTemplate, recipeToFood, computeItems } from "../src";
import { ARROZ, FEIJAO, FRANGO, PAO, WHEY, item } from "./fixtures";

describe("cadastro", () => {
  it("CPF com e sem máscara", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
  });
  it("celular com DDD colado de vários jeitos", () => {
    expect(normalizeMobile("+55 (11) 98765-4321")).toBe("11987654321");
    expect(normalizeMobile("011 98765 4321")).toBe("11987654321");
    expect(normalizeMobile("(20) 98765-4321")).toBeNull(); // DDD inexistente
  });
  it("idade", () => expect(ageOn("1990-12-09", new Date(2026, 11, 8))).toBe(35));
  it("schema", () => {
    const r = patientSchema.safeParse({ fullName: "Ana Teste", birthDate: "10/05/1995", email: "ANA@EX.COM ", mobile: "21 99999-0000", cpf: "529.982.247-25", sex: "F" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ birthDate: "1995-05-10", email: "ana@ex.com", mobile: "21999990000", cpf: "52998224725" });
  });
});

describe("alergias, intolerâncias e aversões", () => {
  it("sinaliza com motivo e distingue tipos", () => {
    const { flags } = checkItems([item(WHEY, 30), item(PAO, 50), item(FEIJAO, 80)], { allergies: ["leite"], intolerances: ["glúten"], aversions: ["feijão"] });
    expect(flags.map((f) => f.kind).sort()).toEqual(["alergia", "aversao", "intolerancia"]);
    expect(flags.find((f) => f.kind === "alergia")!.reason).toMatch(/whey/i);
  });
  it("indica composição desconhecida", () => {
    const { unknown } = checkItems([item({ ...WHEY, ingredients: null, allergens: null }, 30)], { allergies: ["leite"], intolerances: [], aversions: [] });
    expect(unknown).toHaveLength(1);
  });
  it("verifica ingredientes de receitas", () => {
    const panqueca = recipeToFood({ id: "r1", name: "Panqueca proteica", ingredients: [item(PAO, 50), item(WHEY, 30)], yieldGrams: 80, portionGrams: 80 });
    const { flags } = checkItems([item(panqueca, 80)], { allergies: ["leite"], intolerances: [], aversions: [] });
    expect(flags[0].where).toBe("ingrediente");
    // receita: 80 g pronta = soma dos ingredientes (150 + 120 kcal)
    expect(computeItems([item(panqueca, 80)]).energy_kcal.value).toBeCloseTo(270, 9);
  });
});

const tpl = (id: string, name: string, items: ReturnType<typeof item>[], extra: Partial<MealTemplateSummary> = {}): MealTemplateSummary => ({ id, name, category: "almoco", tags: [], favorite: false, archived: false, currentVersion: { id: `v${id}`, templateId: id, versionNumber: 1, items, createdAt: "" }, ...extra });

describe("biblioteca", () => {
  const A = tpl("a", "Almoço arroz, feijão e frango A", [item(ARROZ, 100), item(FEIJAO, 80), item(FRANGO, 120)], { favorite: true });
  const B = tpl("b", "Almoço arroz, feijão e frango B", [item(ARROZ, 150), item(FEIJAO, 80), item(FRANGO, 180)]);
  const C = tpl("c", "Café com pão", [item(PAO, 50)], { category: "cafe", tags: ["rápido"] });
  it("busca por alimento contido, sem acento", () => {
    expect(filterLibrary([A, B, C], { query: "feijao" }).map((t) => t.id)).toEqual(["a", "b"]);
    expect(filterLibrary([A, B, C], { query: "pão" }).map((t) => t.id)).toEqual(["c"]);
    expect(filterLibrary([A, B, C], { favoritesOnly: true }).map((t) => t.id)).toEqual(["a"]);
    expect(filterLibrary([A, B, C], { tags: ["rapido"] }).map((t) => t.id)).toEqual(["c"]);
  });
  it("versões parecidas mostram diferenças de quantidade", () => {
    expect(siblings(A, [A, B, C]).map((t) => t.id)).toEqual(["b"]);
    const d = diffItems(A.currentVersion.items, B.currentVersion.items);
    expect(d.find((x) => x.foodName.startsWith("Feijão"))!.same).toBe(true);
    expect(d.find((x) => x.foodName.startsWith("Arroz"))).toMatchObject({ a: "100 g", b: "150 g", same: false });
  });
});

describe("lista de compras", () => {
  it("considera uma opção por grupo de alternativas e consolida", () => {
    let doc = emptyPlan();
    const d = addDay(doc, "Treino"); doc = d.doc;
    const s = addSlot(doc, d.dayId, "almoco", "12:00"); doc = s.doc;
    const v = (items: ReturnType<typeof item>[]) => ({ id: "v", templateId: "t", versionNumber: 1, items, createdAt: "" });
    doc = setMealFromTemplate(doc, d.dayId, s.slotId, "A", v([item(ARROZ, 100), item(FRANGO, 120)]));
    doc = offerAlternative(doc, d.dayId, s.slotId, optionFromTemplate("B", v([item(ARROZ, 150)])));
    const list = shoppingList(doc, { [d.dayId]: 7 });
    expect(list.find((l) => l.foodId === "taco:3")!.grams).toBe(700);
    expect(list.find((l) => l.foodId === "taco:410")!.grams).toBe(840);
  });
});
