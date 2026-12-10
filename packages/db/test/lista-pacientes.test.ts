import { describe, expect, it } from "vitest";
import { db } from "../src/client";
import { appointments, assessments, patients } from "../src/schema";
import * as patientsSvc from "../src/services/patients";
import * as settingsSvc from "../src/services/settings";
import { nutritionist } from "./helpers";

/** CPF válido (fictício) a partir de 9 dígitos. */
function cpf(base: string) {
  const d = base.split("").map(Number);
  for (const len of [9, 10]) {
    const s = d.slice(0, len).reduce((acc, n, i) => acc + n * (len + 1 - i), 0);
    const r = (s * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join("");
}
const novo = (n: Awaited<ReturnType<typeof nutritionist>>, nome: string, i: number, locationId = "") =>
  patientsSvc.createPatient(n, { fullName: nome, birthDate: "1990-01-01", email: `p${i}${Date.now()}@ex.com`, mobile: "(21) 99876-5432", cpf: cpf(`12345678${i}`), sex: "M", locationId });

describe("lista de pacientes", () => {
  it("ordena por última consulta, nome e data de criação; filtra por local", async () => {
    const n = await nutritionist();
    const loc = await settingsSvc.createLocation(n, "  Consultório   Centro ");
    expect(loc.name).toBe("Consultório Centro");
    const ana = await novo(n, "Ana Teste", 1, loc.id);
    const bruno = await novo(n, "Bruno Teste", 2);
    const carla = await novo(n, "Carla Teste", 3);
    // dois pacientes trazidos do Dietbox, sem nascimento nem sexo
    const [d1] = await db.insert(patients).values({ nutritionistId: n.nutritionistId, fullName: "Dietbox Antigo", externalRef: "dietbox:100" }).returning();
    const [d2] = await db.insert(patients).values({ nutritionistId: n.nutritionistId, fullName: "Dietbox Novo", externalRef: "dietbox:900" }).returning();

    // Bruno: consulta na agenda ontem; Ana: avaliação importada em março; Dietbox Novo: avaliação em junho;
    // Carla: só consulta futura e uma cancelada (não contam)
    const ontem = new Date(Date.now() - 864e5);
    await db.insert(appointments).values([
      { nutritionistId: n.nutritionistId, patientId: bruno.id, kind: "consulta", startsAt: ontem, endsAt: new Date(ontem.getTime() + 36e5), status: "realizada" },
      { nutritionistId: n.nutritionistId, patientId: carla.id, kind: "consulta", startsAt: new Date(Date.now() + 5 * 864e5), endsAt: new Date(Date.now() + 5 * 864e5 + 36e5) },
      { nutritionistId: n.nutritionistId, patientId: carla.id, kind: "consulta", startsAt: new Date(Date.now() - 2 * 864e5), endsAt: new Date(Date.now() - 2 * 864e5 + 36e5), status: "cancelada" },
    ]);
    await db.insert(assessments).values([
      { patientId: ana.id, date: "2026-03-10", status: "parcial", weightKg: 70 },
      { patientId: d2.id, date: "2026-06-20", status: "parcial", weightKg: 80 },
    ]);

    const nomes = async (o: Parameters<typeof patientsSvc.listPatients>[2]) => (await patientsSvc.listPatients(n, "", o)).map((p) => p.fullName);
    expect(await nomes({ sort: "ultima" })).toEqual(["Bruno Teste", "Dietbox Novo", "Ana Teste", "Carla Teste", "Dietbox Antigo"]);
    expect(await nomes({ sort: "nome" })).toEqual(["Ana Teste", "Bruno Teste", "Carla Teste", "Dietbox Antigo", "Dietbox Novo"]);
    expect(await nomes({ sort: "nome-desc" })).toEqual(["Dietbox Novo", "Dietbox Antigo", "Carla Teste", "Bruno Teste", "Ana Teste"]);
    expect(await nomes({ sort: "criacao" })).toEqual(["Carla Teste", "Bruno Teste", "Ana Teste", "Dietbox Novo", "Dietbox Antigo"]);
    // Painel: 5 mais recentes, só quem já teve consulta
    expect(await nomes({ sort: "ultima", limit: 5, onlyWithConsultation: true })).toEqual(["Bruno Teste", "Dietbox Novo", "Ana Teste"]);

    const lista = await patientsSvc.listPatients(n, "", { sort: "ultima" });
    expect(lista.find((p) => p.id === ana.id)).toMatchObject({ lastConsultation: "2026-03-10", locationName: "Consultório Centro" });
    expect(lista.find((p) => p.id === carla.id)?.lastConsultation).toBeNull();
    expect(lista.find((p) => p.id === d1.id)?.age).toBeNull();

    // filtro por local
    expect(await nomes({ locationId: loc.id })).toEqual(["Ana Teste"]);
    expect((await nomes({ locationId: "sem" })).length).toBe(4);

    // local de outro nutricionista não pode ser usado
    const outro = await nutritionist();
    const alheio = await settingsSvc.createLocation(outro, "Academia X");
    await expect(patientsSvc.updatePatient(n, bruno.id, { fullName: "Bruno Teste", birthDate: "01/01/1990", email: "b@ex.com", mobile: "(21) 99876-5432", cpf: cpf("123456782"), sex: "M", locationId: alheio.id })).rejects.toThrow(/Local/);

    // excluir o local deixa os pacientes sem local
    expect((await settingsSvc.listLocations(n))[0].patients).toBe(1);
    await settingsSvc.deleteLocation(n, loc.id);
    expect(await settingsSvc.listLocations(n)).toEqual([]);
    expect((await patientsSvc.getPatient(n, ana.id)).locationId).toBeNull();
  });
});
