import { notFound } from "next/navigation";
import { resolveTargets } from "@porcao/core";
import { library, patientsSvc, plans } from "@porcao/db/services";
import { requireActor } from "@/lib/server";
import { DietBuilder } from "@/components/DietBuilder";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string; planId: string }>; searchParams: Promise<{ vigencia?: string }> }) {
  const { id, planId } = await params;
  const { vigencia } = await searchParams;
  const actor = await requireActor(["nutritionist"]);
  const plan = await plans.getPlan(actor, planId).catch(() => null);
  if (!plan || plan.patientId !== id || plan.status === "arquivado") notFound();
  const [patient, target, templates, restrictions, weight, versions] = await Promise.all([
    patientsSvc.getPatient(actor, id),
    patientsSvc.latestTarget(actor, id),
    library.listTemplates(actor),
    patientsSvc.latestRestrictions(id),
    patientsSvc.latestWeight(id),
    plans.listVersions(actor, id),
  ]);
  return (
    <DietBuilder
      patient={patient}
      plan={{ id: plan.id, name: plan.name, draft: plan.draft, revision: plan.draftRevision, status: plan.status, savedAt: plan.draftSavedAt.toISOString() }}
      targets={target ? resolveTargets(target.input) : null}
      targetInfo={target ? { weightDate: target.input.referenceWeightDate ?? null, method: target.energy.method, createdAt: target.createdAt.toISOString() } : null}
      weightKg={weight?.weightKg ?? null}
      templates={JSON.parse(JSON.stringify(templates))}
      restrictions={restrictions}
      validFrom={vigencia && /^\d{4}-\d{2}-\d{2}$/.test(vigencia) ? vigencia : undefined}
      versions={versions.filter((v) => v.planId === plan.id).map((v) => ({ id: v.id, versionNumber: v.versionNumber, publishedAt: v.publishedAt.toISOString(), validFrom: v.validFrom }))}
    />
  );
}
