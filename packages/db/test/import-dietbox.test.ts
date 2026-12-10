import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { brDate, categoryByName, categoryFor, protocolFor } from "../src/import-dietbox";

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
  it("reconhece o protocolo de dobras do Dietbox", () => {
    expect(protocolFor("7 Pregas: Jackson, Pollock & Ward")).toBe("JP7");
    expect(protocolFor("3 Pregas: Jackson & Pollock")).toBe("JP3");
    expect(protocolFor("Guedes")).toBe("GUEDES3");
    expect(protocolFor("Bioimpedância")).toBe("bioimpedancia");
    expect(protocolFor(null)).toBeNull();
  });
  it("usa o dia de Brasília e o nome da refeição do plano", () => {
    expect(brDate("2026-12-10T01:30:00+00:00")).toBe("2026-12-09");
    expect(categoryByName("Café da manhã")).toBe("cafe");
    expect(categoryByName("Pré-treino")).toBe("pre_treino");
    expect(categoryByName("Lanche da tarde")).toBe("lanche_tarde");
    expect(categoryByName("Hidratação")).toBe("outro");
  });
});
