"use client";
/** Agenda: semana em grade de horários. Previsões de retorno (lilás) no topo do dia, consultas (azul) e livres (cinza) no horário. */
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api } from "@/lib/api-client";
import { AGENDA_DEFAULTS, KIND, hm, statusLabel, titleOf, ymd, type AgendaSettings, type Row } from "@/lib/agenda";
import { AppointmentModal, draftFrom, newDraft, type Draft } from "@/components/agenda/AppointmentModal";

type View = "dia" | "semana" | "mes";
const HOUR_PX = 52;
const startOf = (d: Date, v: View) => { const x = new Date(d); x.setHours(0, 0, 0, 0); if (v === "semana") x.setDate(x.getDate() - x.getDay()); if (v === "mes") { x.setDate(1); x.setDate(1 - x.getDay()); } return x; };
const add = (d: Date, v: View, n: number) => { const x = new Date(d); if (v === "dia") x.setDate(x.getDate() + n); if (v === "semana") x.setDate(x.getDate() + 7 * n); if (v === "mes") { x.setDate(1); x.setMonth(x.getMonth() + n); } return x; };

export default function Agenda() {
  const [view, setView] = useState<View>("semana");
  const [ref, setRef] = useState(() => new Date());
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cfg, setCfg] = useState<AgendaSettings>(AGENDA_DEFAULTS);
  // "Apenas horários agendados": esconde horas e dias vazios (fica salvo neste navegador).
  const [onlyBooked, setOnlyBooked] = useState(false);
  useEffect(() => { setOnlyBooked(localStorage.getItem("agenda.apenasAgendados") === "1"); }, []);
  const toggleOnly = (v: boolean) => { setOnlyBooked(v); localStorage.setItem("agenda.apenasAgendados", v ? "1" : "0"); };
  useEffect(() => { api<AgendaSettings>("/settings/agenda").then(setCfg).catch(() => {}); }, []);
  useEffect(() => {
    if (window.innerWidth < 768) setView("dia");
    const q = new URLSearchParams(window.location.search).get("data");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) setRef(new Date(`${q}T12:00`));
  }, []);
  const from = useMemo(() => startOf(ref, view), [ref, view]);
  const to = useMemo(() => { if (view !== "mes") return add(from, view, 1); const x = new Date(from); x.setDate(x.getDate() + 42); return x; }, [from, view]);
  const load = () => api<Row[]>(`/appointments?from=${from.toISOString()}&to=${to.toISOString()}`).then(setRows);
  useEffect(() => { load(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const allDays = useMemo(() => { const out: Date[] = []; for (let d = new Date(from); d < to; d.setDate(d.getDate() + 1)) out.push(new Date(d)); return out; }, [from, to]);
  const byDay = (d: Date) => rows.filter((r) => ymd(new Date(r.a.startsAt)) === ymd(d));
  // Semana: só os dias de atendimento (Configurações › Agenda), mais qualquer dia que tenha algo marcado.
  const days = view === "semana" ? allDays.filter((d) => byDay(d).length > 0 || (!onlyBooked && cfg.days.includes(d.getDay()))) : allDays;
  // Grade: horário de atendimento configurado; se algo foi marcado fora dele, a grade se estende até ali.
  const timed = rows.filter((r) => !r.a.allDay && days.some((d) => ymd(d) === ymd(new Date(r.a.startsAt))));
  const minH = Math.min(cfg.startHour, ...timed.map((r) => new Date(r.a.startsAt).getHours()));
  const maxH = Math.max(cfg.endHour, ...timed.map((r) => { const e = new Date(r.a.endsAt); return ymd(e) !== ymd(new Date(r.a.startsAt)) ? 24 : e.getHours() + (e.getMinutes() ? 1 : 0); }));
  const endH = (r: Row) => { const s0 = new Date(r.a.startsAt), e = new Date(r.a.endsAt); return ymd(e) !== ymd(s0) ? 24 : Math.max(s0.getHours() + 1, e.getHours() + (e.getMinutes() ? 1 : 0)); };
  const bookedHours = [...new Set(timed.flatMap((r) => { const h0 = new Date(r.a.startsAt).getHours(); return Array.from({ length: endH(r) - h0 }, (_, i) => h0 + i); }))].sort((a, b) => a - b);
  const compact = onlyBooked && view !== "mes";
  const hours = compact ? bookedHours : Array.from({ length: maxH - minH }, (_, i) => minH + i);
  /** Posição vertical (px) de um horário na grade, inclusive quando horas vazias estão escondidas. */
  const yOf = (d: Date) => { const i = hours.indexOf(d.getHours()); return i < 0 ? 0 : (i * 60 + d.getMinutes()) * HOUR_PX / 60; };
  const gapBefore = (i: number) => compact && i > 0 && hours[i] !== hours[i - 1] + 1;
  const today = ymd(new Date());
  const title = view === "mes" ? ref.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
    : view === "dia" ? ref.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })
    : `${allDays[0].toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} – ${allDays[6].toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" })}`;
  const open = (r: Row) => setDraft(draftFrom(r));

  return (
    <div className="mx-auto max-w-7xl space-y-3 p-4 lg:p-6">
      {draft && <AppointmentModal initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); load(); }} />}
      <h1 className="large-title">Agenda</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button className="btn px-2.5" aria-label="Anterior" onClick={() => setRef(add(ref, view, -1))}><ChevronLeft size={16} /></button>
          <button className="btn" onClick={() => setRef(new Date())}>Hoje</button>
          <button className="btn px-2.5" aria-label="Próximo" onClick={() => setRef(add(ref, view, 1))}><ChevronRight size={16} /></button>
        </div>
        <div className="mr-auto text-[15px] font-semibold" data-testid="periodo">{title.charAt(0).toUpperCase() + title.slice(1)}</div>
        <div className="segmented flex">{(["dia", "semana", "mes"] as View[]).map((v) => <button key={v} className={view === v ? "tab-active" : "tab"} onClick={() => setView(v)}>{v === "mes" ? "Mês" : v === "dia" ? "Dia" : "Semana"}</button>)}</div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-slate-600">{(["consulta", "previsao", "livre"] as const).map((k) => <span key={k} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${KIND[k].dot}`} />{KIND[k].label}</span>)}</div>

      {view === "mes" ? (
        <div className="card overflow-hidden p-0">
          <div className="grid grid-cols-7 border-b border-navy-900/[0.06] text-center text-[11px] font-semibold uppercase text-slate-500">{["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const items = byDay(d);
              const other = d.getMonth() !== ref.getMonth();
              return (
                <button key={d.toISOString()} className={`min-h-24 border-b border-r border-navy-900/[0.05] p-1 text-left align-top transition hover:bg-white/60 ${other ? "bg-slate-50/50 text-slate-400" : ""}`} onClick={() => setDraft(newDraft({ date: ymd(d) }))} aria-label={`Agendar em ${d.toLocaleDateString("pt-BR")}`}>
                  <div className={`mb-0.5 grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${ymd(d) === today ? "bg-brand-600 text-white" : ""}`}>{d.getDate()}</div>
                  {items.slice(0, 4).map((r) => <div key={r.a.id} className={`mb-0.5 truncate rounded px-1 text-[10px] font-medium ${KIND[r.a.kind].chip} ${r.a.status === "cancelada" ? "line-through opacity-60" : ""}`}>{r.a.allDay ? "" : `${hm(new Date(r.a.startsAt))} `}{titleOf(r)}</div>)}
                  {items.length > 4 && <div className="text-[10px] text-slate-500">+{items.length - 4}</div>}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card overflow-x-auto p-0" data-testid="grade-agenda">
          <div className={view === "semana" ? "min-w-[760px]" : ""}>
            {/* Cabeçalho dos dias + previsões de retorno no topo */}
            <div className="grid border-b border-navy-900/[0.08]" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
              <div />
              {days.map((d) => (
                <div key={d.toISOString()} className={`border-l border-navy-900/[0.06] px-1 pb-1.5 pt-2 ${ymd(d) === today ? "bg-brand-50/60" : ""}`}>
                  <button className={`group mb-1 flex w-full items-center justify-center gap-1 rounded-md py-0.5 text-xs font-semibold transition hover:bg-brand-500/10 ${ymd(d) === today ? "text-brand-700" : "text-slate-600"}`} title="Agendar neste dia" aria-label={`Agendar em ${d.toLocaleDateString("pt-BR")}`} onClick={() => setDraft(newDraft({ date: ymd(d) }))}>{d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "")}<Plus size={12} className="opacity-0 transition group-hover:opacity-100" /></button>
                  <div className="space-y-0.5" data-testid="previsoes-do-dia">
                    {byDay(d).filter((r) => r.a.allDay).map((r) => (
                      <button key={r.a.id} onClick={() => open(r)} title={`${KIND.previsao.label}: ${titleOf(r)} · ${statusLabel(r.a.kind, r.a.status)}`}
                        className={`block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold ${KIND.previsao.block} ${r.a.status === "realizada" || r.a.status === "cancelada" ? "opacity-50 line-through" : ""}`}>
                        {r.a.status === "confirmada" ? "✓ " : ""}{titleOf(r)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {compact && hours.length === 0 && <div className="px-4 py-10 text-center text-sm text-slate-500" data-testid="agenda-vazia">Nenhum horário agendado neste período.</div>}
            {/* Grade de horários */}
            <div className="relative grid" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
              <div>{hours.map((h, i) => <div key={h} className={`relative border-b border-transparent text-right text-[10px] text-slate-400 ${gapBefore(i) ? "border-t-2 border-dashed border-t-slate-300" : ""}`} data-gap={gapBefore(i) || undefined} style={{ height: HOUR_PX }}><span className="absolute -top-1.5 right-1.5">{String(h).padStart(2, "0")}:00</span></div>)}</div>
              {days.map((d) => (
                <div key={d.toISOString()} className={`relative border-l border-navy-900/[0.06] ${ymd(d) === today ? "bg-brand-50/30" : ""}`}>
                  {hours.map((h, i) => (
                    <div key={h} className={`border-b border-navy-900/[0.05] ${gapBefore(i) ? "border-t-2 border-dashed border-t-slate-300" : ""}`} style={{ height: HOUR_PX }}>
                      {[0, 30].map((m) => <button key={m} aria-label={`Agendar ${d.toLocaleDateString("pt-BR")} ${String(h).padStart(2, "0")}:${m ? "30" : "00"}`} className="block h-1/2 w-full transition hover:bg-brand-500/10" onClick={() => setDraft(newDraft({ date: ymd(d), time: `${String(h).padStart(2, "0")}:${m ? "30" : "00"}` }))} />)}
                    </div>
                  ))}
                  {byDay(d).filter((r) => !r.a.allDay).map((r) => {
                    const s = new Date(r.a.startsAt), e = new Date(r.a.endsAt);
                    const top = yOf(s);
                    const height = Math.max(22, ((e.getTime() - s.getTime()) / 60000) * HOUR_PX / 60 - 2);
                    const off = r.a.status === "cancelada" || r.a.status === "faltou";
                    return (
                      <button key={r.a.id} onClick={() => open(r)} data-testid="bloco-agenda" data-kind={r.a.kind}
                        className={`absolute inset-x-0.5 overflow-hidden rounded-lg border px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm transition hover:brightness-105 ${KIND[r.a.kind].block} ${off ? "opacity-45" : ""}`}
                        style={{ top: top + 1, height }}>
                        <div className={`font-semibold ${off ? "line-through" : ""}`}>{titleOf(r)}</div>
                        <div className="opacity-90">{hm(s)}{r.a.modality === "online" ? " · online" : ""} · {statusLabel(r.a.kind, r.a.status).toLowerCase()}</div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {view !== "mes" && (
        <div className="glass sticky bottom-24 z-10 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 lg:bottom-4" data-testid="barra-agenda">
          <span className="text-[13px] font-semibold text-navy-900">Apenas horários agendados</span>
          <button role="switch" aria-checked={onlyBooked} aria-label="Apenas horários agendados" onClick={() => toggleOnly(!onlyBooked)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${onlyBooked ? "bg-brand-500" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${onlyBooked ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      )}
      <p className="text-xs text-slate-500">Para agendar, clique na data ou num horário vazio: abre a janela com Consulta, Previsão de retorno e Livre. Clique num agendamento para editar, mudar a situação ou apagar. Lembretes por e-mail/WhatsApp e Google Agenda dependem de credenciais (Configurações › Integrações).</p>
    </div>
  );
}
