import { notFound } from "next/navigation";
import { patientsSvc } from "@porcao/db/services";
import { requireActor } from "@/lib/server";
import { PatientChart } from "@/components/patient/PatientChart";

export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; nova?: string }> }) {
  const { id } = await params;
  const { aba, nova } = await searchParams;
  const actor = await requireActor(["nutritionist", "secretary"]);
  const patient = await patientsSvc.getPatient(actor, id).catch(() => null);
  if (!patient) notFound();
  return <PatientChart patient={JSON.parse(JSON.stringify(patient))} role={actor.role} initialTab={aba ?? (actor.role === "nutritionist" ? "consultas" : "acesso")} initialNewOn={nova && /^\d{4}-\d{2}-\d{2}$/.test(nova) ? nova : undefined} />;
}
