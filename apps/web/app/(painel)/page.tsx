import Link from "next/link";
import { clinic } from "@porcao/db/services";
import { requireActor } from "@/lib/server";
import { PatientSearch } from "@/components/PatientSearch";
import { Aniversariantes } from "@/components/Aniversariantes";
import { DashboardAgenda } from "@/components/agenda/DashboardAgenda";

export const dynamic = "force-dynamic";

export default async function Painel() {
  const actor = await requireActor(["nutritionist", "secretary"]);
  const d = await clinic.dashboard(actor);
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="large-title">Olá, {actor.name.replace(/^Dra?\.?\s+/i, "").split(" ")[0]}</h1>
        <div className="flex gap-2"><Link className="btn" href="/agenda">Agenda</Link><Link className="btn-primary" href="/pacientes/novo">Novo paciente</Link></div>
      </div>
      <PatientSearch mode="recentes" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
        <DashboardAgenda today={JSON.parse(JSON.stringify(d.today))} week={d.week} forecasts={JSON.parse(JSON.stringify(d.forecasts))} canOpenPatient={actor.role === "nutritionist"} />
      </div>
      <Aniversariantes list={d.birthdays} todayDay={d.todayDay} month={d.month} canOpenPatient={actor.role === "nutritionist"} />
    </div>
  );
}
