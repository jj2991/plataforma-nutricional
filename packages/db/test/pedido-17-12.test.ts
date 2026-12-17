import { describe, expect, it } from "vitest";
import { nutritionist } from "./helpers";
import * as foodsSvc from "../src/services/foods";
import * as library from "../src/services/library";

describe("pedido do Jorge (17/12)", () => {
  it("editar um alimento meu atualiza as refeições salvas que já o usavam", async () => {
    const n = await nutritionist();
    const f = await foodsSvc.createLabelFood(n, { name: `Geleia teste ${Date.now()}`, portionGrams: 100, nutrients: { energy_kcal: 155, protein_g: 0, carbohydrate_g: 0, lipids_g: 0 } });
    const t = await library.createTemplate(n, { name: "Lanche geleia", category: "lanche_tarde" } as never, [{ foodId: f.id, quantity: 32, unit: "g" }] as never);
    await foodsSvc.updateLabelFood(n, f.id, { name: f.name, portionGrams: 32, portionLabel: "1 colher de sopa", nutrients: { energy_kcal: 30, protein_g: 0, carbohydrate_g: 7.5, lipids_g: 0 } });
    const row = (await library.listTemplates(n)).find((x) => x.id === (t as { id: string }).id)!;
    const v = { items: row.currentVersion.items, totals: row.totals };
    expect(v.items[0].food.nutrients.carbohydrate_g).toBe(7.5);
    expect(v.totals.carbohydrate_g.value).toBeCloseTo(7.5);
    expect(v.totals.energy_kcal.value).toBeCloseTo(30);
  });
});
