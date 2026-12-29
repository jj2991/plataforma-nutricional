import { describe, expect, it } from "vitest";
import { db } from "../src/client";
import { appointments, patients } from "../src/schema";
import * as clinic from "../src/services/clinic";
import { nutritionist } from "./helpers";

const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00-03:00`);

describe("página inicial (pedido de 29/12)", () => {
  it("próximos agendamentos: todas as consultas e livres de hoje em diante, sem limite de dias nem de quantidade", async () => {
    const n = await nutritionist();
    const [p] = await db.insert(patients).values({ nutritionistId: n.nutritionistId, fullName: "Paciente Futuro" }).returning();
    const base = Date.now() + 864e5;
    await db.insert(appointments).values(Array.from({ length: 60 }, (_, i) => {
      const startsAt = new Date(base + i * 2 * 864e5);
      return { nutritionistId: n.nutritionistId, startsAt, endsAt: new Date(startsAt.getTime() + 36e5), ...(i % 2 ? { kind: "livre" as const, notes: `Livre ${i}` } : { kind: "consulta" as const, patientId: p.id }) };
    }));
    await db.insert(appointments).values({ nutritionistId: n.nutritionistId, kind: "livre", notes: "Passado", startsAt: new Date(Date.now() - 3 * 864e5), endsAt: new Date(Date.now() - 3 * 864e5 + 36e5) });
    const { today } = await clinic.dashboard(n);
    expect(today).toHaveLength(60);
    expect(today.filter((r) => r.a.kind === "livre")).toHaveLength(30);
  });

  it("previsões de retorno: só a semana pedida (domingo a sábado)", async () => {
    const n = await nutritionist();
    const [p] = await db.insert(patients).values({ nutritionistId: n.nutritionistId, fullName: "Paciente Retorno" }).returning();
    const dias = ["2030-01-05", "2030-01-06", "2030-01-12", "2030-01-13"]; // sáb, dom, sáb, dom
    await db.insert(appointments).values(dias.map((d) => ({ nutritionistId: n.nutritionistId, patientId: p.id, kind: "previsao" as const, allDay: true, startsAt: at(d), endsAt: at(d) })));
    const list = async (w: string) => (await clinic.weekForecasts(n, w)).map((r) => r.a.startsAt.toISOString().slice(0, 10));
    expect(await list("2030-01-06")).toEqual(["2030-01-06", "2030-01-12"]);
    expect(await list("2030-01-13")).toEqual(["2030-01-13"]);
    expect(await list("2029-12-30")).toEqual(["2030-01-05"]);
    await expect(clinic.weekForecasts(n, "x")).rejects.toThrow("Semana inválida");
    const { week } = await clinic.dashboard(n);
    expect(new Date(`${week}T12:00:00Z`).getUTCDay()).toBe(0);
  });
});
