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
      <div className="grid gap-4 md:grid-cols-3">
        <section className="card p-4 md:col-span-1">
          <h2 className="mb-2 text-sm font-semibold">Agenda de hoje</h2>
          {d.today.length ? d.today.map(({ a, patientName }) => (
            <div key={a.id} className="flex items-center justify-between border-b border-navy-900/[0.06] py-1.5 text-sm">
              <span><b className="num">{new Date(a.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b> {patientName ?? (a.kind === "bloqueio" ? "Bloqueio" : "—")}</span>
              {a.patientId && actor.role === "nutritionist" ? <Link className="btn-ghost" href={`/pacientes/${a.patientId}`}>Iniciar atendimento</Link> : <span className="chip">{a.status}</span>}
            </div>
          )) : <p className="text-sm text-slate-500">Nenhum atendimento hoje.</p>}
        </section>
        <section className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Diário dos pacientes</h2>
          {d.recentDiary.length ? d.recentDiary.map(({ e, name }) => (
            <Link key={e.id} href={`/pacientes/${e.patientId}?aba=diario`} className="block border-b border-navy-900/[0.06] py-1.5 text-sm hover:bg-slate-50">
              <b>{name}</b> · {e.slotLabel ?? "fora do plano"} · {new Date(e.date + "T12:00").toLocaleDateString("pt-BR")} {e.time}
              <div className="truncate text-xs text-slate-500">{e.text}</div>
            </Link>
          )) : <p className="text-sm text-slate-500">Sem registros recentes.</p>}
        </section>
        <section className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Mensagens</h2>
          {d.recentMessages.length ? d.recentMessages.map(({ m, name }) => (
            <Link key={m.id} href={`/pacientes/${m.patientId}?aba=chat`} className="block border-b border-navy-900/[0.06] py-1.5 text-sm hover:bg-slate-50"><b>{name}</b><div className="truncate text-xs text-slate-500">{m.text}</div></Link>
          )) : <p className="text-sm text-slate-500">Nenhuma mensagem nova.</p>}
        </section>
      </div>
    </div>
  );
}
