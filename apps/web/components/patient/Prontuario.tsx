"use client";
/** Prontuário em linha do tempo: um cartão por consulta, com avaliação, informações, dieta e meta. */
import { useEffect, useState } from "react";
import { CalendarCheck, ChevronDown, ClipboardList, FileText, Plus, Ruler, Target, UtensilsCrossed, X } from "lucide-react";
import { NUTRIENTS, fmt, type MacroKey } from "@porcao/core";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

const KINDS = [["consulta", "Consulta"], ["retorno", "Retorno"], ["evolucao", "Evolução"], ["nota", "Nota"], ["recordatorio24h", "Recordatório 24 h"], ["habitos", "Hábitos"], ["exame", "Exame"], ["orientacao", "Orientação"]] as const;
const KIND_LABEL: Record<string, string> = Object.fromEntries([...KINDS, ["anamnese", "Anamnese"], ["questionario", "Questionário"], ["anexo", "Anexo"]]);

type Delta = { weightKg: number | null; fatPct: number | null; leanKg: number | null; waistCm: number | null } | null;
interface Consultation {
  date: string; title: string; isConsult: boolean;
  appointment: { kind: string; status: string; modality: string; startsAt: string } | null;
  notes: { id: string; kind: string; title: string; content: string; private: boolean; occurredAt: string }[];
  assessment: { id: string; status: string; method: string | null; weightKg: number | null; heightCm: number | null; bmi: number | null; fatPct: number | null; leanKg: number | null; waistCm: number | null; hipCm: number | null; delta: Delta } | null;
  target: { method: string; formula: string | null; bmrKcal: number | null; teeKcal: number | null; activityFactor: number | null; adjustmentKcal: number | null; targetKcal: number; macros: { key: MacroKey; gPerDay: number; gPerKg: number; pct: number }[] } | null;
  diet: { id: string; planId: string; versionNumber: number; validFrom: string; days: { name: string; kcal: number | null; protein: number | null; carb: number | null; fat: number | null; meals: { time: string; label: string; main: string; alternatives: number }[] }[] } | null;
}

const dt = (d: string) => new Date(d + "T12:00");
const sign = (v: number | null, digits = 1) => (v === null ? "" : `${v > 0 ? "+" : ""}${fmt(v, digits)}`);

export function Prontuario({ patient }: { patient: PatientInfo }) {
  const [items, setItems] = useState<Consultation[] | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ kind: "evolucao", title: "", content: "", private: true, date: new Date().toISOString().slice(0, 10) });
  const load = () => api<Consultation[]>(`/patients/${patient.id}/consultations`).then((l) => { setItems(l); if (l[0]) setOpen((o) => (Object.keys(o).length ? o : { [l[0].date]: true })); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await api(`/patients/${patient.id}/records`, { body: { kind: f.kind, title: f.title, content: f.content, private: f.private, occurredAt: new Date(`${f.date}T12:00:00-03:00`).toISOString() } });
    setF({ ...f, title: "", content: "" }); setAdding(false); setOpen({ [f.date]: true }); load();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Linha do tempo</h2>
        <button className={adding ? "btn" : "btn-primary"} onClick={() => setAdding(!adding)}>{adding ? <><X size={16} /> Fechar</> : <><Plus size={16} /> Nova anotação</>}</button>
      </div>

      {adding && (
        <form className="card grid gap-2 p-4 md:grid-cols-[160px_160px_1fr]" onSubmit={save}>
          <div><label className="label" htmlFor="nr-date">Data</label><input id="nr-date" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="label" htmlFor="nr-kind">Tipo</label><select id="nr-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label className="label" htmlFor="nr-title">Título</label><input id="nr-title" className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></div>
          <div className="md:col-span-3"><label className="label" htmlFor="nr-content">Anotações</label><textarea id="nr-content" className="input" rows={f.kind === "recordatorio24h" ? 8 : 4} placeholder={f.kind === "recordatorio24h" ? "Horário — alimento — quantidade…" : "O que foi conversado, condutas, observações…"} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></div>
          <div className="flex items-center justify-between md:col-span-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.private} onChange={(e) => setF({ ...f, private: e.target.checked })} /> Nota privada (o paciente não vê)</label>
            <button className="btn-primary">Registrar</button>
          </div>
          <p className="text-[11px] text-slate-500 md:col-span-3">A anotação entra na consulta do mesmo dia. Avaliação, meta e dieta publicadas no dia também aparecem juntas.</p>
        </form>
      )}

      {items === null && <p className="text-sm text-slate-500">Carregando…</p>}
      {items?.length === 0 && <div className="card p-6 text-center text-sm text-slate-500">Nenhuma consulta registrada ainda.</div>}

      <ol className="relative space-y-3 pl-6 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-0.5 before:rounded-full before:bg-navy-900/10" data-testid="linha-do-tempo">
        {items?.map((c) => {
          const isOpen = !!open[c.date];
          const d = dt(c.date);
          return (
            <li key={c.date} className="relative">
              <span className={`absolute -left-6 top-6 grid h-5 w-5 place-items-center rounded-full ring-4 ring-[#f2f3f8] ${c.isConsult ? "bg-brand-600" : "bg-slate-300"}`} aria-hidden />
              <article className="card overflow-hidden" data-testid="consulta">
                <button className="flex w-full items-center gap-4 p-4 text-left transition hover:bg-white/50" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [c.date]: !isOpen })}>
                  <div className="grid w-14 shrink-0 place-items-center rounded-2xl bg-navy-900 py-1.5 text-white">
                    <span className="text-xl font-bold leading-none">{d.getDate()}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/70">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")} {String(d.getFullYear()).slice(2)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[16px] font-bold">{c.title}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {c.assessment?.weightKg != null && <span className="chip"><Ruler size={12} className="mr-1" />{fmt(c.assessment.weightKg, 1)} kg{c.assessment.delta?.weightKg != null ? ` (${sign(c.assessment.delta.weightKg)})` : ""}</span>}
                      {c.assessment?.fatPct != null && <span className="chip">{fmt(c.assessment.fatPct, 1)}% gordura</span>}
                      {c.target && <span className="chip"><Target size={12} className="mr-1" />{fmt(c.target.targetKcal)} kcal</span>}
                      {c.diet && <span className="chip bg-brand-50 text-brand-800"><UtensilsCrossed size={12} className="mr-1" />Dieta v{c.diet.versionNumber}</span>}
                      {!c.isConsult && c.notes[0] && <span className="chip">{KIND_LABEL[c.notes[0].kind] ?? c.notes[0].kind}</span>}
                    </div>
                  </div>
                  <ChevronDown size={20} className={`shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="grid gap-3 border-t border-navy-900/[0.06] p-4 md:grid-cols-2">
                    <Section icon={<CalendarCheck size={16} />} title="Informações da consulta" className="md:col-span-2">
                      {c.appointment && <p className="mb-2 text-xs text-slate-500">{c.appointment.kind === "retorno" ? "Retorno" : "Consulta"} {c.appointment.modality} · {new Date(c.appointment.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {c.appointment.status}</p>}
                      {c.notes.length === 0 && <p className="text-sm text-slate-500">Sem anotações.</p>}
                      {c.notes.map((n) => (
                        <div key={n.id} className="mb-2 last:mb-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-sm"><b>{n.title}</b><span className="chip">{KIND_LABEL[n.kind] ?? n.kind}</span>{n.private ? <span className="chip">privada</span> : <span className="chip bg-brand-50 text-brand-800">compartilhada</span>}</div>
                          {n.content && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{n.content}</p>}
                        </div>
                      ))}
                    </Section>

                    {c.assessment && (
                      <Section icon={<Ruler size={16} />} title="Avaliação física" action={<a className="btn-ghost" href={`/pacientes/${patient.id}?aba=avaliacao`}>Ver detalhes</a>}>
                        <div className="grid grid-cols-2 gap-2">
                          <Stat label="Peso" value={c.assessment.weightKg} unit="kg" delta={c.assessment.delta?.weightKg} goodDown />
                          <Stat label="% de gordura" value={c.assessment.fatPct} unit="%" delta={c.assessment.delta?.fatPct} goodDown />
                          <Stat label="Massa magra" value={c.assessment.leanKg} unit="kg" delta={c.assessment.delta?.leanKg} />
                          <Stat label="Cintura" value={c.assessment.waistCm} unit="cm" delta={c.assessment.delta?.waistCm} goodDown />
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500">{c.assessment.method ?? "Sem composição corporal"}{c.assessment.bmi ? ` · IMC ${fmt(c.assessment.bmi, 1)}` : ""}{c.assessment.status === "parcial" ? " · avaliação parcial" : ""}{c.assessment.delta ? " · variação desde a avaliação anterior" : ""}</p>
                      </Section>
                    )}

                    {c.target && (
                      <Section icon={<Target size={16} />} title="Meta">
                        <div className="grid grid-cols-3 gap-2">
                          <Stat label="TMB" value={c.target.bmrKcal} unit="kcal" digits={0} />
                          <Stat label="GET" value={c.target.teeKcal} unit="kcal" digits={0} />
                          <Stat label="Meta" value={c.target.targetKcal} unit="kcal" digits={0} strong />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">{c.target.macros.map((m) => <span key={m.key} className="chip">{NUTRIENTS[m.key].label}: {fmt(m.gPerDay)} g · {fmt(m.gPerKg, 1)} g/kg</span>)}</div>
                        <p className="mt-2 text-[11px] text-slate-500">{c.target.method === "manual" ? "Meta manual" : `${c.target.formula}${c.target.activityFactor ? ` × ${fmt(c.target.activityFactor, 3)}` : ""}${c.target.adjustmentKcal ? ` · ajuste ${sign(c.target.adjustmentKcal, 0)} kcal` : ""}`}</p>
                      </Section>
                    )}

                    {c.diet && (
                      <Section icon={<ClipboardList size={16} />} title={`Dieta — versão ${c.diet.versionNumber}`} className="md:col-span-2"
                        action={<div className="flex gap-1"><a className="btn-ghost" href={`/api/pdf/${c.diet.id}`} target="_blank" rel="noreferrer"><FileText size={14} /> PDF</a><a className="btn-ghost" href={`/pacientes/${patient.id}/dieta/${c.diet.planId}`}>Abrir plano</a></div>}>
                        {c.diet.days.map((day) => (
                          <div key={day.name} className="mb-2 last:mb-0">
                            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2"><b className="text-sm">{day.name}</b><span className="num text-xs text-slate-600">{fmt(day.kcal)} kcal · P {fmt(day.protein)} g · C {fmt(day.carb)} g · G {fmt(day.fat)} g</span></div>
                            <ul className="divide-y divide-navy-900/[0.06] rounded-xl bg-white/50">
                              {day.meals.map((m) => <li key={m.time + m.label} className="flex items-center gap-3 px-3 py-1.5 text-sm"><span className="num w-11 shrink-0 text-xs font-semibold text-slate-500">{m.time}</span><span className="w-32 shrink-0 font-medium">{m.label}</span><span className="min-w-0 flex-1 truncate text-slate-600">{m.main}</span>{m.alternatives > 0 && <span className="chip shrink-0">+{m.alternatives} {m.alternatives > 1 ? "opções" : "opção"}</span>}</li>)}
                            </ul>
                          </div>
                        ))}
                      </Section>
                    )}
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Section({ icon, title, children, action, className = "" }: { icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-white/45 p-3 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-navy-800"><span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-white">{icon}</span>{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, unit, delta, goodDown, digits = 1, strong }: { label: string; value: number | null; unit: string; delta?: number | null; goodDown?: boolean; digits?: number; strong?: boolean }) {
  const good = delta == null || delta === 0 ? null : (delta < 0) === !!goodDown;
  return (
    <div className="rounded-xl bg-white/70 p-2">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className={`num text-[17px] font-bold ${strong ? "text-brand-700" : ""}`}>{value == null ? "—" : fmt(value, digits)} <span className="text-[11px] font-medium text-slate-500">{value == null ? "" : unit}</span></div>
      {delta != null && <div className={`num text-[11px] font-semibold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{sign(delta, digits)} {unit}</div>}
    </div>
  );
}
