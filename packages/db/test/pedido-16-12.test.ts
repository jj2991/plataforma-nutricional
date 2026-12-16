import { describe, expect, it } from "vitest";
import { nutritionist } from "./helpers";
import * as patientsSvc from "../src/services/patients";
import * as clinic from "../src/services/clinic";
import * as consultations from "../src/services/consultations";
import { login } from "../src/services/auth";

describe("pedido do Jorge (16/12)", () => {
  it("login e senha do app definidos à mão; em branco volta ao e-mail + CPF", async () => {
    const n = await nutritionist();
    const email = `m${Date.now()}@ex.com`;
    const p = await patientsSvc.createPatient(n, { fullName: "Maria Manual", birthDate: "1990-01-01", email, cpf: "52998224725", sex: "F" });
    expect(await login(email, "52998224725")).not.toBeNull();
    const user = `maria${Date.now()}`;
    const st = await patientsSvc.setAppCredentials(n, p.id, { login: user.toUpperCase(), password: "abc123" });
    expect(st.login).toMatchObject({ email: user, manualLogin: true, manualPassword: true });
    expect(await login(email, "52998224725")).toBeNull();
    expect(await login(user, "52998224725")).toBeNull();
    const ok = await login(user, "abc123");
    expect(ok?.actor.role).toBe("patient");
    expect((await patientsSvc.invitePatient(n, p.id)).password).toBe("abc123");
    // Login repetido é recusado
    const outra = await patientsSvc.createPatient(n, { fullName: "Outra Pessoa", birthDate: "1990-01-01", sex: "F" });
    await expect(patientsSvc.setAppCredentials(n, outra.id, { login: user })).rejects.toThrow(/em uso/);
    await patientsSvc.setAppCredentials(n, p.id, { login: "", password: "" });
    expect(await login(email, "52998224725")).not.toBeNull();
  });

  it("resumo novo no dia marca a consulta como realizada; previsão nova nasce como paciente avisado", async () => {
    const n = await nutritionist();
    const p = await patientsSvc.createPatient(n, { fullName: "Carlos Agenda", birthDate: "1985-05-05", sex: "M" });
    const c = await clinic.schedule(n, { kind: "consulta", patientId: p.id, startsAt: new Date("2027-04-12T14:00:00-03:00"), durationMin: 60 });
    expect(c.status).toBe("agendada");
    await patientsSvc.saveAssessment(n, p.id, { date: "2027-04-12", weightKg: 80, heightCm: 180 });
    expect((await clinic.patientAppointments(n, p.id)).find((x) => x.id === c.id)?.status).toBe("realizada");
    const c2 = await clinic.schedule(n, { kind: "consulta", patientId: p.id, startsAt: new Date("2027-05-12T10:00:00-03:00"), durationMin: 60 });
    await consultations.createConsultation(n, p.id, { date: "2027-05-11", summary: "outro dia" });
    expect((await clinic.patientAppointments(n, p.id)).find((x) => x.id === c2.id)?.status).toBe("agendada");
    await consultations.createConsultation(n, p.id, { date: "2027-05-12", summary: "retorno" });
    expect((await clinic.patientAppointments(n, p.id)).find((x) => x.id === c2.id)?.status).toBe("realizada");
    const f = await clinic.schedule(n, { kind: "previsao", patientId: p.id, startsAt: new Date("2027-07-01T12:00:00-03:00") });
    expect(f.status).toBe("confirmada");
  });
});
