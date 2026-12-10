import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { categoryFor } from "../src/import-dietbox";

describe("importador do Dietbox", () => {
  it("leva cada grupo do Dietbox para a categoria certa", () => {
    expect(categoryFor({ id: "1", name: "01 - pão 1", type: "calculated", groups: [{ name: "breakfast" }] })).toBe("cafe");
    expect(categoryFor({ id: "2", name: "0 - carbo", type: "calculated", groups: [{ name: "lunch" }] })).toBe("almoco");
    expect(categoryFor({ id: "3", name: "07 - pão", type: "calculated", groups: [{ name: "snack" }] })).toBe("lanche_tarde");
    expect(categoryFor({ id: "4", name: "06 - fruta", type: "calculated", groups: [{ name: "ceia" }] })).toBe("ceia");
    expect(categoryFor({ id: "5", name: "_00 - Suplementação", type: "calculated", groups: [{ name: "breakfast" }] })).toBe("outro");
    expect(categoryFor({ id: "6", name: "10 - Panqueca", type: "calculated", groups: [] })).toBe("outro");
  });
  it("o mapa de alimentos só aponta para fontes conhecidas", () => {
    const map = JSON.parse(readFileSync(new URL("../../../data/dietbox-food-map.json", import.meta.url), "utf8")).foods;
    for (const e of Object.values(map) as { source: string; ref?: string; name: string }[]) {
      expect(["TACO", "IBGE", "ROTULO"]).toContain(e.source);
      if (e.source !== "ROTULO") expect(e.ref).toBeTruthy();
      expect(e.name.trim()).not.toBe("");
    }
  });
});
