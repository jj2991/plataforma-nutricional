import Link from "next/link";
import { clinic } from "@porcao/db/services";
import { requireActor } from "@/lib/server";
import { PatientSearch } from "@/components/PatientSearch";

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
      <PatientSearch />
      <div className="grid gap-4">
        <section className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Agenda de hoje</h2>
          {d.today.length ? d.today.map(({ a, patientName }) => (
            <div key={a.id} className="flex items-center justify-between border-b border-navy-900/[0.06] py-1.5 text-sm">
              <span><b className="num">{new Date(a.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b> {patientName ?? (a.kind === "bloqueio" ? "Bloqueio" : "—")}</span>
              {a.patientId && actor.role === "nutritionist" ? <Link className="btn-ghost" href={`/pacientes/${a.patientId}`}>Iniciar atendimento</Link> : <span className="chip">{a.status}</span>}
            </div>
          )) : <p className="text-sm text-slate-500">Nenhum atendimento hoje.</p>}
        </section>
      </div>
    </div>
  );
}
