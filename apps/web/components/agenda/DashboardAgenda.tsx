"use client";
/** Painel inicial: agenda de hoje e previsões de retorno da semana. Clicar num item abre o popup de edição. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { KIND, statusLabel, titleOf, type Row } from "@/lib/agenda";
import { AppointmentModal, draftFrom, type Draft } from "./AppointmentModal";

const TZ = "America/Sao_Paulo";

export function DashboardAgenda({ today, forecasts, canOpenPatient }: { today: Row[]; forecasts: (Row & { mobile: string | null })[]; canOpenPatient: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  return (
    <>
      {draft && <AppointmentModal initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); router.refresh(); }} />}
      <section className="card p-4" data-testid="agenda-hoje">
        <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Agenda de hoje</h2><Link className="btn-ghost" href="/agenda">Abrir agenda <ArrowRight size={14} /></Link></div>
        {today.length ? today.map((r) => (
          <div key={r.a.id} className="flex items-center justify-between gap-2 border-b border-navy-900/[0.06] py-1 text-sm">
            <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-white/70" onClick={() => setDraft(draftFrom(r))} title="Editar agendamento">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${KIND[r.a.kind].dot}`} />
              <b className="num">{new Date(r.a.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ })}</b>
              <span className={`truncate ${r.a.status === "cancelada" ? "line-through opacity-60" : ""}`}>{titleOf(r)}</span>
              <span className="shrink-0 text-xs text-slate-500">· {statusLabel(r.a.kind, r.a.status).toLowerCase()}</span>
            </button>
            {r.a.patientId && canOpenPatient && <Link className="btn-ghost shrink-0" href={`/pacientes/${r.a.patientId}`}>Iniciar atendimento</Link>}
          </div>
        )) : <p className="text-sm text-slate-500">Nenhum atendimento hoje.</p>}
      </section>
      <section className="card p-4" data-testid="previsoes-semana">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-violet-500" />Previsões de retorno da semana</h2>
        <p className="mb-2 text-xs text-slate-500">Pacientes para avisar sobre o retorno. Clique para marcar como avisado ou mudar a data.</p>
        {forecasts.length ? forecasts.map((r) => {
          const tel = (r.mobile ?? "").replace(/\D/g, "");
          return (
            <div key={r.a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-900/[0.06] py-1 text-sm">
              <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-white/70" onClick={() => setDraft(draftFrom(r))}>
                <b className="num">{new Date(r.a.startsAt).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: TZ })}</b>
                <span className="truncate">{r.patientName}</span>
                {r.a.status === "confirmada" && <span className={`chip ${KIND.previsao.chip}`}>avisado</span>}
              </button>
              <span className="flex gap-1">
                {tel && <a className="btn-ghost" href={`https://wa.me/55${tel.replace(/^55/, "")}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                {r.a.patientId && canOpenPatient && <Link className="btn-ghost" href={`/pacientes/${r.a.patientId}`}>Abrir</Link>}
              </span>
            </div>
          );
        }) : <p className="text-sm text-slate-500">Nenhuma previsão de retorno nesta semana.</p>}
      </section>
    </>
  );
}
