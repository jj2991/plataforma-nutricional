/**
 * API JSON única usada pelo painel web e pelo app Expo do paciente.
 * Cada rota chama um serviço de @porcao/db/services, onde ficam as permissões.
 */
import { auth, clinic, consultationsSvc, settingsSvc, diary, photosSvc, foodsSvc, library, noticesSvc, patientsSvc, plans, privacy, storage, type Actor, Invalid } from "@porcao/db/services";
import { AVERAGE_ID, calculateEnergy, calculateEnergyAverage, manualEnergy, FORMULAS, ACTIVITY_LEVELS, PHYSICAL_ACTIVITIES, INJURY_FACTORS, SKINFOLD_PROTOCOLS } from "@porcao/core";

export interface Ctx {
  actor: Actor | null;
  params: Record<string, string>;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  query: URLSearchParams;
  req: Request;
}
type Handler = (c: Ctx & { actor: Actor }) => Promise<unknown>;
type PublicHandler = (c: Ctx) => Promise<unknown>;

const today = () => new Date().toISOString().slice(0, 10);

export const PUBLIC_ROUTES: Record<string, PublicHandler> = {
  "POST /auth/first-access": async ({ body }) => ({ userId: await auth.redeemToken(body.token, body.password) }),
  "POST /auth/reset-request": async ({ body }) => {
    const token = await auth.requestPasswordReset(body.email ?? "");
    // Sem SMTP configurado, o link aparece só no log do servidor (desenvolvimento).
    if (token) console.info(`[recuperação de conta] /primeiro-acesso?token=${token}`);
    return { ok: true };
  },
  "POST /auth/reset": async ({ body }) => ({ userId: await auth.redeemToken(body.token, body.password) }),
};

export const ROUTES: Record<string, Handler> = {
  "GET /me": async ({ actor }) => actor,
  "GET /settings/agenda": async ({ actor }) => settingsSvc.agendaSettings(actor),
  "PUT /settings/agenda": async ({ actor, body }) => settingsSvc.saveAgendaSettings(actor, body ?? {}),
  "GET /settings/professional": async ({ actor }) => settingsSvc.professionalData(actor),
  "PUT /settings/professional": async ({ actor, body }) => settingsSvc.saveProfessionalData(actor, body ?? {}),

  // Recado do nutri (popup de 24 h no app)
  "GET /notices": async ({ actor }) => noticesSvc.listNotices(actor),
  "POST /notices": async ({ actor, body }) => noticesSvc.createNotice(actor, body ?? {}),
  "DELETE /notices/:id": async ({ actor, params }) => { await noticesSvc.deleteNotice(actor, params.id); return { ok: true }; },
  "GET /app/notices": async ({ actor }) => noticesSvc.takePendingNotices(actor),
  "GET /settings/locations": async ({ actor }) => settingsSvc.listLocations(actor),
  "POST /settings/locations": async ({ actor, body }) => settingsSvc.createLocation(actor, body?.name),
  "PUT /settings/locations/:id": async ({ actor, params, body }) => { await settingsSvc.renameLocation(actor, params.id, body?.name); return { ok: true }; },
  "DELETE /settings/locations/:id": async ({ actor, params }) => { await settingsSvc.deleteLocation(actor, params.id); return { ok: true }; },

  // Pacientes
  "GET /patients": async ({ actor, query }) => patientsSvc.listPatients(actor, query.get("q") ?? "", {
    archived: query.get("archived") === "1",
    sort: (["ultima", "nome", "nome-desc", "criacao"] as const).find((s) => s === query.get("ordem")) ?? "nome",
    locationId: query.get("local") || undefined,
    limit: Number(query.get("limite")) || undefined,
    onlyWithConsultation: query.get("comConsulta") === "1",
  }),
  "POST /patients": async ({ actor, body }) => patientsSvc.createPatient(actor, body),
  "GET /patients/:id": async ({ actor, params }) => patientsSvc.getPatient(actor, params.id),
  "PUT /patients/:id": async ({ actor, params, body }) => patientsSvc.updatePatient(actor, params.id, body),
  "POST /patients/:id/archive": async ({ actor, params, body }) => patientsSvc.setArchived(actor, params.id, body.archived !== false),
  "DELETE /patients/:id": async ({ actor, params }) => { await patientsSvc.deletePatient(actor, params.id); return { ok: true }; },
  "POST /patients/:id/invite": async ({ actor, params }) => patientsSvc.invitePatient(actor, params.id),
  "GET /patients/:id/app-access": async ({ actor, params }) => patientsSvc.getAppAccess(actor, params.id),
  "PUT /patients/:id/app-access": async ({ actor, params, body }) => patientsSvc.setAppAccess(actor, params.id, body ?? {}),
  "PUT /patients/:id/app-credentials": async ({ actor, params, body }) => patientsSvc.setAppCredentials(actor, params.id, body ?? {}),
  "POST /patients/:id/app-password": async ({ actor, params }) => patientsSvc.revealAppPassword(actor, params.id),
  "POST /patients/:id/reveal-cpf": async ({ actor, params }) => ({ cpf: await patientsSvc.revealCpf(actor, params.id) }),
  "GET /patients/:id/anamnesis": async ({ actor, params }) => patientsSvc.anamnesisHistory(actor, params.id),
  "POST /patients/:id/anamnesis": async ({ actor, params, body }) => patientsSvc.saveAnamnesis(actor, params.id, body.data, body.changeNote, body.date || undefined, body.editId || undefined),
  "GET /patients/:id/assessments": async ({ actor, params }) => patientsSvc.listAssessments(actor, params.id),
  "POST /patients/:id/assessments": async ({ actor, params, body }) => patientsSvc.saveAssessment(actor, params.id, body),
  "POST /patients/:id/assessments/share": async ({ actor, params, body }) => patientsSvc.shareAssessments(actor, params.id, Array.isArray(body?.ids) ? body.ids : []),
  "GET /patients/:id/photos": async ({ actor, params }) => patientsSvc.listPhotos(actor, params.id),
  "POST /patients/:id/photos": async ({ actor, params, body }) => patientsSvc.addPhoto(actor, params.id, body),
  "GET /patients/:id/target": async ({ actor, params }) => patientsSvc.latestTarget(actor, params.id),
  "POST /patients/:id/target": async ({ actor, params, body }) => {
    const opts = {
      activityLevel: body.activityLevel || undefined,
      activityFactor: body.activityFactor ? Number(body.activityFactor) : undefined,
      injuryFactor: body.injuryFactor ? Number(body.injuryFactor) : undefined,
      activities: body.activities ?? [],
      adjustmentKcal: Number(body.adjustmentKcal ?? 0),
      pregnancy: body.pregnancy?.trimester ? { trimester: Number(body.pregnancy.trimester) as 1 | 2 | 3, reference: body.pregnancy.reference === "fao_2004" ? "fao_2004" as const : "iom_2005" as const } : null,
    };
    const energy = body.method === "formula"
      ? body.formulaId === AVERAGE_ID
        ? (({ skipped: _s, ...e }) => e)(calculateEnergyAverage(Array.isArray(body.formulaIds) ? body.formulaIds : [], body.params, opts))
        : calculateEnergy(body.formulaId, body.params, opts)
      : manualEnergy(Number(body.energyKcal), body.manual ?? null);
    return patientsSvc.saveTarget(actor, params.id, energy, { ...body.input, energyKcal: energy.targetKcal }, body.date || undefined, body.editId || undefined);
  },
  "GET /patients/:id/targets": async ({ actor, params }) => patientsSvc.listTargets(actor, params.id),
  "DELETE /clinical/:kind/:id": async ({ actor, params }) => { await patientsSvc.deleteClinical(actor, params.kind as patientsSvc.ClinicalKind, params.id); return { ok: true }; },
  "GET /formulas": async () => FORMULAS.filter((f) => !f.hidden).map(({ compute, ...f }) => f),
  "GET /energy-catalog": async () => ({ activityLevels: ACTIVITY_LEVELS, activities: PHYSICAL_ACTIVITIES, injuryFactors: INJURY_FACTORS }),
  "GET /skinfold-protocols": async () => SKINFOLD_PROTOCOLS.map(({ compute, ...p }) => p),
  "GET /patients/:id/before-after": async ({ actor, params }) => photosSvc.beforeAfter(actor, params.id),
  "GET /patients/:id/consultations": async ({ actor, params }) => consultationsSvc.consultations(actor, params.id),
  "POST /patients/:id/consultations": async ({ actor, params, body }) => consultationsSvc.createConsultation(actor, params.id, body),
  "PUT /consultations/:id": async ({ actor, params, body }) => consultationsSvc.updateConsultation(actor, params.id, body),
  "DELETE /consultations/:id": async ({ actor, params }) => consultationsSvc.deleteConsultation(actor, params.id),
  "DELETE /patients/:id/days/:date": async ({ actor, params }) => consultationsSvc.deleteDay(actor, params.id, params.date),
  "GET /patients/:id/records": async ({ actor, params }) => patientsSvc.timeline(actor, params.id),
  "POST /patients/:id/records": async ({ actor, params, body }) => patientsSvc.addRecord(actor, params.id, { ...body, occurredAt: body.occurredAt ? new Date(body.occurredAt) : undefined }),
  "GET /patients/:id/plans": async ({ actor, params }) => plans.listPlans(actor, params.id),
  "POST /patients/:id/plans": async ({ actor, params, body }) => plans.createPlan(actor, params.id, body.name ?? "Plano alimentar", body.from),
  "GET /patients/:id/versions": async ({ actor, params }) => plans.listVersions(actor, params.id),
  "GET /patients/:id/diary": async ({ actor, params, query }) => diary.listEntries(actor, params.id, query.get("since") ?? undefined),
  "POST /patients/:id/diary": async ({ actor, params, body }) => diary.createEntry(actor, params.id, body),
  "GET /patients/:id/messages": async ({ actor, params }) => diary.listMessages(actor, params.id),
  "POST /patients/:id/messages": async ({ actor, params, body }) => diary.sendMessage(actor, params.id, body.text ?? "", body.fileId),
  "POST /patients/:id/water": async ({ actor, params, body }) => ({ totalMl: await diary.logWater(actor, params.id, body.date ?? today(), Number(body.ml)) }),
  "GET /patients/:id/reminders": async ({ actor, params }) => diary.listReminders(actor, params.id),
  "POST /patients/:id/reminders": async ({ actor, params, body }) => diary.saveReminder(actor, params.id, body),
  "GET /patients/:id/export": async ({ actor, params }) => privacy.exportPatient(actor, params.id),
  "GET /patients/:id/questionnaires": async ({ actor, params }) => clinic.listQuestionnaires(actor, params.id),
  "POST /patients/:id/questionnaires": async ({ actor, params, body }) => clinic.sendQuestionnaire(actor, body.templateId, params.id),
  "POST /questionnaires/:id/answer": async ({ actor, params, body }) => clinic.answerQuestionnaire(actor, params.id, body.answers),
  "GET /patients/:id/audit": async ({ actor, params }) => clinic.auditTrail(actor, params.id),

  // Diário
  "POST /diary/:id/comments": async ({ actor, params, body }) => diary.commentEntry(actor, params.id, body.text ?? ""),

  // Alimentos
  "GET /foods": async ({ actor, query }) => foodsSvc.searchFoods(actor, {
    q: query.get("q") ?? undefined, source: query.get("source") ?? undefined, group: query.get("group") ?? undefined,
    nutrient: (query.get("nutrient") as never) ?? undefined, min: query.get("min") ? Number(query.get("min")) : undefined,
  }),
  "GET /foods/sources": async () => foodsSvc.listSources(),
  "GET /foods/:id/equivalents": async ({ actor, params }) => foodsSvc.equivalentFoods(actor, params.id),
  "POST /foods/label": async ({ actor, body }) => foodsSvc.createLabelFood(actor, body),
  "GET /foods/mine": async ({ actor }) => foodsSvc.listMyFoods(actor),
  "PUT /foods/mine/:id": async ({ actor, params, body }) => foodsSvc.updateLabelFood(actor, params.id, body),
  "DELETE /foods/mine/:id": async ({ actor, params }) => foodsSvc.deleteLabelFood(actor, params.id),

  // Biblioteca
  "GET /library": async ({ actor, query }) => library.listTemplates(actor, { includeArchived: query.get("archived") === "1" }),
  "POST /library": async ({ actor, body }) => library.createTemplate(actor, body.template, body.items),
  "PATCH /library/:id": async ({ actor, params, body }) => library.updateTemplateMeta(actor, params.id, body),
  "POST /library/:id/versions": async ({ actor, params, body }) => library.updateTemplateItems(actor, params.id, body.items),
  "GET /library/:id/versions": async ({ actor, params }) => library.templateHistory(actor, params.id),
  "DELETE /library/:id": async ({ actor, params }) => library.deleteTemplate(actor, params.id),
  "POST /library/:id/duplicate": async ({ actor, params, body }) => library.duplicateTemplate(actor, params.id, body.name, body.multiplier ?? 1, body.overrides ?? {}),
  "POST /library/items": async ({ actor, body }) => library.buildItems(actor, body.items),
  "GET /recipes": async ({ actor }) => library.listRecipes(actor),
  "POST /recipes": async ({ actor, body }) => library.createRecipe(actor, body),
  "PUT /recipes/:id": async ({ actor, params, body }) => library.updateRecipe(actor, params.id, body),
  "PATCH /recipes/:id": async ({ actor, params, body }) => library.patchRecipe(actor, params.id, body),
  "POST /recipes/:id/duplicate": async ({ actor, params, body }) => library.duplicateRecipe(actor, params.id, body?.name),
  "GET /day-templates": async ({ actor }) => library.listDayTemplates(actor),
  "POST /day-templates": async ({ actor, body }) => library.saveDayTemplate(actor, body.name, body.document),
  "PUT /day-templates/:id": async ({ actor, params, body }) => library.updateDayTemplate(actor, params.id, body.name, body.document),
  "DELETE /day-templates/:id": async ({ actor, params }) => library.deleteDayTemplate(actor, params.id),

  // Planos
  "GET /plans/:id": async ({ actor, params }) => plans.getPlan(actor, params.id),
  "PUT /plans/:id/draft": async ({ actor, params, body }) => plans.saveDraft(actor, params.id, body.draft, Number(body.revision)),
  "POST /plans/:id/check": async ({ params, body, actor }) => { await plans.getPlan(actor, params.id); return plans.prePublishCheck(params.id, body.draft); },
  "POST /plans/:id/publish": async ({ actor, params, body }) => plans.publish(actor, params.id, body),
  "PUT /plans/:id": async ({ actor, params, body }) => plans.renamePlan(actor, params.id, String(body.name ?? "")),
  "DELETE /plans/:id": async ({ actor, params }) => plans.deletePlan(actor, params.id),
  "POST /plans/:id/share": async ({ actor, params }) => plans.sharePdf(actor, params.id),
  "GET /versions/:id": async ({ actor, params }) => {
    const v = await plans.getVersion(actor, params.id);
    return actor.role === "patient" ? plans.patientView(v) : v;
  },

  // App do paciente
  "GET /app/today": async ({ actor }) => {
    if (actor.role !== "patient" || !actor.patientId) throw new Invalid("Somente pacientes");
    const pid = actor.patientId;
    const v = await plans.currentPublished(actor, pid, today());
    return {
      patientId: pid,
      name: actor.name,
      plan: v ? plans.patientView(v) : null,
      waterMl: await diary.waterToday(pid, today()),
      beforeAfter: await photosSvc.beforeAfter(actor, pid),
      nextAppointment: await clinic.nextAppointment(pid),
      messages: (await diary.listMessages(actor, pid)).slice(-5),
      evolution: await patientsSvc.appEvolution(pid),
      nextVisit: await clinic.nextVisit(pid),
      visits: await clinic.nextVisits(pid),
      contact: await patientsSvc.appContact(pid),
    };
  },

  /** "Ver como paciente": o nutricionista recebe exatamente o que o app do paciente recebe. */
  "GET /patients/:id/app-preview": async ({ actor, params }) => {
    if (actor.role !== "nutritionist") throw new Invalid("Somente o nutricionista");
    const p = await patientsSvc.getPatient(actor, params.id);
    const v = await plans.currentPublished(actor, p.id, today());
    return {
      patientId: p.id,
      name: p.fullName,
      plan: v ? plans.patientView(v) : null,
      waterMl: await diary.waterToday(p.id, today()),
      beforeAfter: await photosSvc.beforeAfter(actor, p.id, { asPatient: true }),
      nextAppointment: await clinic.nextAppointment(p.id),
      messages: (await diary.listMessages(actor, p.id)).slice(-5),
      evolution: await patientsSvc.appEvolution(p.id),
      nextVisit: await clinic.nextVisit(p.id),
      visits: await clinic.nextVisits(p.id),
      contact: await patientsSvc.appContact(p.id),
    };
  },

  // Arquivos
  "GET /files/:id/url": async ({ actor, params }) => ({ url: await storage.fileUrl(actor, params.id) }),

  // Agenda e consultório
  "GET /appointments": async ({ actor, query }) => clinic.listAppointments(actor, new Date(query.get("from") ?? today()), new Date(query.get("to") ?? new Date(Date.now() + 7 * 864e5).toISOString())),
  "GET /appointments/forecasts": async ({ actor, query }) => clinic.weekForecasts(actor, query.get("week") ?? ""),
  "POST /appointments": async ({ actor, body }) => clinic.schedule(actor, { ...body, startsAt: new Date(body.startsAt) }),
  "PUT /appointments/:id": async ({ actor, params, body }) => clinic.schedule(actor, { ...body, startsAt: new Date(body.startsAt) }, params.id),
  "DELETE /appointments/:id": async ({ actor, params }) => clinic.deleteAppointment(actor, params.id),
  "GET /patients/:id/appointments": async ({ actor, params }) => clinic.patientAppointments(actor, params.id),
  "POST /appointments/:id/status": async ({ actor, params, body }) => clinic.setAppointmentStatus(actor, params.id, body.status),
  "GET /services": async ({ actor }) => clinic.listServices(actor),
  "POST /services": async ({ actor, body }) => clinic.createService(actor, body),
  "GET /finance": async ({ actor, query }) => clinic.financeYear(actor, Number(query.get("ano")) || new Date().getFullYear()),
  "POST /finance/entries": async ({ actor, body }) => clinic.createEntry(actor, body),
  "PUT /finance/entries/:id": async ({ actor, params, body }) => clinic.updateEntry(actor, params.id, body),
  "DELETE /finance/entries/:id": async ({ actor, params }) => clinic.deleteEntry(actor, params.id),
  "GET /patients/:id/finance": async ({ actor, params }) => clinic.patientFinance(actor, params.id),
  "POST /questionnaires": async ({ actor, body }) => clinic.createQuestionnaire(actor, body.name, body.questions),
  "GET /dashboard": async ({ actor }) => clinic.dashboard(actor),
};

export function match(table: Record<string, unknown>, method: string, path: string) {
  const parts = path.split("/").filter(Boolean);
  for (const key of Object.keys(table)) {
    const [m, pattern] = key.split(" ");
    if (m !== method) continue;
    const pp = pattern.split("/").filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < pp.length; i++) {
      if (pp[i].startsWith(":")) params[pp[i].slice(1)] = decodeURIComponent(parts[i]);
      else if (pp[i] !== parts[i]) { ok = false; break; }
    }
    if (ok) return { key, params };
  }
  return null;
}
