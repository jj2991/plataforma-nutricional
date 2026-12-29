"use client";
/** Painel inicial: todas as próximas marcações (Consulta e Livre) e previsões de retorno de uma semana, com navegação. Clicar num item abre o popup de edição. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api-client";
import { KIND, addDays, statusLabel, titleOf, type Row } from "@/lib/agenda";
import { AppointmentModal, draftFrom, type Draft } from "./AppointmentModal";

const TZ = "America/Sao_Paulo";
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
function dayLabel(key: string) {
  const t = dayKey(new Date().toISOString());
  const tomorrow = dayKey(new Date(Date.now() + 864e5).toISOString());
  const d = new Date(`${key}T12:00:00-03:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: TZ });
  return key === t ? `Hoje · ${d}` : key === tomorrow ? `Amanhã · ${d}` : d.charAt(0).toUpperCase() + d.slice(1);
}

type Forecast = Row & { mobile: string | null };
const short = (day: string) => day.slice(8, 10) + "/" + day.slice(5, 7);

export function DashboardAgenda({ today, week: currentWeek, forecasts: initial, canOpenPatient }: { today: Row[]; week: string; forecasts: Forecast[]; canOpenPatient: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [week, setWeek] = useState(currentWeek);
  const [forecasts, setForecasts] = useState(initial);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const asked = useRef(currentWeek);
  /** Troca de semana (ou recarrega a atual); se clicar rápido, só vale a última pedida. */
  async function loadWeek(w: string) {
    asked.current = w; setWeek(w); setErr("");
    if (w !== week) setForecasts([]);
    setLoading(true);
    try { const list = await api<Forecast[]>(`/appointments/forecasts?week=${w}`); if (asked.current === w) setForecasts(list); }
    catch (e) { if (asked.current === w) setErr((e as Error).message); }
    finally { if (asked.current === w) setLoading(false); }
  }
  const weekName = week === currentWeek ? "Esta semana" : week === addDays(currentWeek, 7) ? "Próxima semana" : week === addDays(currentWeek, -7) ? "Semana passada" : "";
  return (
    <>
      {draft && <AppointmentModal initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); router.refresh(); loadWeek(week); }} />}
      <section className="card min-w-0 p-4" data-testid="agenda-hoje">
        <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Próximos agendamentos{today.length > 0 && <span className="font-normal text-slate-500"> · {today.length}</span>}</h2><Link className="btn-ghost" href="/agenda">Abrir agenda <ArrowRight size={14} /></Link></div>
        <div className="max-h-[28rem] overflow-y-auto">
        {today.length ? [...new Set(today.map((r) => dayKey(r.a.startsAt)))].map((k) => (
          <div key={k} className="mb-2 last:mb-0" data-testid="dia-agenda">
            <div className={`mt-1 text-[11px] font-semibold uppercase tracking-wider ${k === dayKey(new Date().toISOString()) ? "text-brand-700" : "text-slate-500"}`}>{dayLabel(k)}</div>
            {today.filter((r) => dayKey(r.a.startsAt) === k).map((r) => (
              <div key={r.a.id} className="flex items-center justify-between gap-2 border-b border-navy-900/[0.06] py-1 text-sm">
                <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-white/70" onClick={() => setDraft(draftFrom(r))} title="Editar agendamento">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${KIND[r.a.kind].dot}`} />
                  <b className="num">{new Date(r.a.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ })}</b>
                  <span className={`truncate ${r.a.status === "cancelada" ? "line-through opacity-60" : ""}`}>{titleOf(r)}</span>
                  <span className="shrink-0 text-xs text-slate-500">· {statusLabel(r.a.kind, r.a.status).toLowerCase()}</span>
                </button>
                {r.a.patientId && canOpenPatient && <Link className="btn-ghost shrink-0" href={`/pacientes/${r.a.patientId}`}>{k === dayKey(new Date().toISOString()) ? "Iniciar atendimento" : "Ver perfil"}</Link>}
              </div>
            ))}
          </div>
        )) : <p className="text-sm text-slate-500">Nenhuma consulta ou horário livre marcado daqui para a frente.</p>}
        </div>
      </section>
      <section className="card min-w-0 p-4" data-testid="previsoes-semana">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${KIND.previsao.dot}`} />Previsões de retorno da semana</h2>
        <p className="mb-2 text-xs text-slate-500">Pacientes para avisar sobre o retorno. Clique para marcar como avisado ou mudar a data.</p>
        <div className="mb-2 flex items-center gap-1">
          <button className="btn px-2.5" aria-label="Semana anterior" onClick={() => loadWeek(addDays(week, -7))}><ChevronLeft size={16} /></button>
          <div className="min-w-0 flex-1 text-center text-[13px] font-semibold" data-testid="semana-previsoes">{weekName && `${weekName} · `}{short(week)} a {short(addDays(week, 6))}</div>
          {week !== currentWeek && <button className="btn-ghost" onClick={() => loadWeek(currentWeek)}>Hoje</button>}
          <button className="btn px-2.5" aria-label="Próxima semana" onClick={() => loadWeek(addDays(week, 7))}><ChevronRight size={16} /></button>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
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
                {tel && <a className="btn-ghost" href={`https://wa.me/${(r.mobile ?? "").startsWith("+") ? tel : `55${tel.replace(/^55/, "")}`}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                {r.a.patientId && canOpenPatient && <Link className="btn-ghost" href={`/pacientes/${r.a.patientId}`}>Abrir</Link>}
              </span>
            </div>
          );
        }) : !err && <p className="text-sm text-slate-500">{loading ? "Carregando…" : "Nenhuma previsão de retorno nesta semana."}</p>}
      </section>
    </>
  );
}
