"use client";
/** Aplicativo do paciente (versão web). O app Expo em apps/mobile consome a mesma API. */
import { useEffect, useMemo, useState } from "react";
import { itemText, computeSlot, describeQuantity, fmt, referenceOption, shoppingList, sortSlots, type DayPlan, type PlanDocument, type Totals } from "@porcao/core";
import { api } from "@/lib/api-client";
import { NumberInput } from "./NumberInput";
import { EvolutionCharts } from "./patient/EvolutionCharts";
import { ComparisonView } from "./patient/ComparisonView";
import { compareAssessments, shortDate, summaryOf, type AssessmentLike, type PatientLike } from "@/lib/assessment-compare";
import { BeforeAfter, type BeforeAfterData } from "./BeforeAfter";
import { MacroLine } from "./Nutrition";
import { BRAND } from "@/lib/brand";
import { BookOpenText, House, ShoppingBasket, TrendingUp } from "lucide-react";

const TAB_ICONS = { hoje: House, evolucao: TrendingUp, plano: BookOpenText, compras: ShoppingBasket } as const;
const TAB_LABELS = { hoje: "Hoje", evolucao: "Evolução", plano: "Plano", compras: "Compras" } as const;

interface Today { patientId: string; name: string; plan: { id: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> } | null; waterMl: number; beforeAfter?: BeforeAfterData | null; nextAppointment: { startsAt: string; modality: string } | null; messages: { text: string; createdAt: string }[]; evolution?: { patient: PatientLike; assessments: AssessmentLike[] } | null }
type Tab = "hoje" | "evolucao" | "plano" | "compras";

export function todaysDay(doc: PlanDocument, date = new Date()): DayPlan | undefined {
  return doc.days.find((d) => d.weekdays.includes(date.getDay())) ?? doc.days.find((d) => !d.weekdays.length) ?? doc.days[0];
}

/** Com `previewPatientId`, o nutricionista vê exatamente a tela do paciente. O paciente só visualiza: nada é gravado pelo app. */
export function PatientApp({ previewPatientId }: { previewPatientId?: string } = {}) {
  const [t, setT] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("hoje");
  const load = () => api<Today>(previewPatientId ? `/patients/${previewPatientId}/app-preview` : "/app/today").then(setT);
  useEffect(() => { load(); }, []);
  if (!t) return <div className="p-6 text-sm text-slate-500">Carregando…</div>;
  return (
    <div>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-navy-900/[0.92] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white backdrop-blur-2xl backdrop-saturate-150">
        <div className="flex items-center gap-3"><img src={BRAND.logo.green} alt="Logo" className="h-8 w-auto" /><div><div className="text-[11px] font-medium uppercase tracking-wider text-white/60">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</div><div className="text-[17px] font-semibold">Olá, {t.name.split(" ")[0]}</div></div></div>
        {!previewPatientId && <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 transition active:scale-95" onClick={async () => { await api("/auth/logout", { method: "POST" }); location.href = "/entrar"; }}>Sair</button>}
      </header>
      <fieldset disabled={!!previewPatientId} className="m-0 min-w-0 border-0 p-4 pb-28">
        {tab === "hoje" && <Hoje t={t} goEvolution={() => setTab("evolucao")} />}
        {tab === "evolucao" && <Evolucao t={t} />}
        {tab === "plano" && <Plano t={t} />}
        {tab === "compras" && <Compras t={t} />}
      </fieldset>
      <nav className="glass bg-white/80 fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[25rem] -translate-x-1/2 rounded-[26px] px-1 py-1.5">
        {(["hoje", "evolucao", "plano", "compras"] as Tab[]).map((x) => { const I = TAB_ICONS[x]; return <button key={x} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold transition active:scale-95 ${tab === x ? "text-brand-700" : "text-slate-500"}`} onClick={() => setTab(x)}><I aria-hidden size={22} strokeWidth={tab === x ? 2.4 : 1.8} />{TAB_LABELS[x]}</button>; })}
      </nav>
    </div>
  );
}

function Hoje({ t, goEvolution }: { t: Today; goEvolution: () => void }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const now = new Date().toTimeString().slice(0, 5);
  const slots = day ? sortSlots(day.slots) : [];
  const next = slots.find((s) => s.time >= now) ?? slots[0];
  const ev = t.evolution;
  const last = ev?.assessments.length ? ev.assessments[ev.assessments.length - 1] : null;
  const ls = last && ev ? summaryOf(last, ev.patient) : null;
  return (
    <div className="space-y-4">
      {t.beforeAfter && <BeforeAfter d={t.beforeAfter} compact />}
      {!t.plan && <p className="rounded-2xl bg-white/50 p-3 text-sm">Seu nutricionista ainda não publicou seu plano.</p>}
      {next && (
        <section className="rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-[0_12px_30px_-12px_rgba(52,119,63,0.7)] [&_b]:text-white" data-testid="proxima-refeicao">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/75">Próxima refeição · {next.time}</div>
          <div className="text-xl font-bold">{next.label}</div>
          <ul className="mt-1 text-sm">{referenceOption(next)?.items.map((i) => { const x = itemText(i); return <li key={i.id} className="whitespace-pre-line">{x.text}{x.quantity && <> — <b>{x.quantity}</b></>}</li>; })}</ul>
        </section>
      )}
      {last && ls && (
        <button type="button" className="card block w-full p-4 text-left transition active:scale-[0.99]" onClick={goEvolution} data-testid="ultima-avaliacao">
          <div className="flex items-center justify-between"><span className="font-semibold">Última avaliação</span><span className="text-xs text-slate-500">{shortDate(last.date)}</span></div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Stat label="Peso" value={last.weightKg} unit="kg" />
            <Stat label="Gordura" value={ls.fatPct} unit="%" />
            <Stat label="Massa magra" value={ls.leanKg} unit="kg" />
          </div>
          <div className="mt-2 text-xs font-semibold text-brand-700">Ver minha evolução ›</div>
        </button>
      )}
      {day && <section className="card p-4"><div className="mb-1 font-semibold">Hoje: {day.name}</div>{slots.map((s) => <div key={s.id} className="flex justify-between border-t border-navy-900/[0.06] py-1 text-sm"><span>{s.time} {s.label}</span><span className="text-slate-500">{referenceOption(s)?.name}</span></div>)}</section>}
      {t.nextAppointment && <section className="card p-4 text-sm"><b>Próxima consulta:</b> {new Date(t.nextAppointment.startsAt).toLocaleString("pt-BR")} ({t.nextAppointment.modality})</section>}
    </div>
  );
}

function Stat({ label, value, unit, delta, downGood }: { label: string; value: number | null | undefined; unit: string; delta?: number | null; downGood?: boolean }) {
  const has = typeof value === "number" && Number.isFinite(value);
  const good = delta == null || Math.abs(delta) < 1e-9 || downGood === undefined ? null : (delta < 0) === downGood;
  return (
    <div className="rounded-2xl bg-navy-900/[0.04] px-2 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="num text-base font-bold">{has ? fmt(value as number, 1) : "—"}{has && <span className="ml-0.5 text-[11px] font-medium text-slate-500">{unit}</span>}</div>
      {delta != null && <div className={`num text-[11px] font-semibold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{delta > 0 ? "+" : ""}{fmt(delta, 1)} {unit}</div>}
    </div>
  );
}

/** Evolução das avaliações físicas, só leitura: resumo, gráficos, primeira × última e histórico. */
function Evolucao({ t }: { t: Today }) {
  const ev = t.evolution;
  const list = ev?.assessments ?? [];
  const sorted = useMemo(() => [...list].sort((a, b) => a.date.localeCompare(b.date)), [list]);
  const all = useMemo(() => (ev ? compareAssessments(sorted, ev.patient) : null), [ev, sorted]);
  const firstLast = useMemo(() => (ev && sorted.length ? compareAssessments(sorted.length > 1 ? [sorted[0], sorted[sorted.length - 1]] : sorted, ev.patient) : null), [ev, sorted]);
  if (!ev || !sorted.length || !all || !firstLast) return <p className="rounded-2xl bg-white/50 p-3 text-sm">Ainda não há avaliações físicas registradas.</p>;
  const pts = all.points;
  const first = pts[0], last = pts[pts.length - 1];
  const d = (k: "weightKg" | "fatPct" | "leanKg" | "fatKg" | "waistCm") => (pts.length > 1 && first[k] != null && last[k] != null ? (last[k] as number) - (first[k] as number) : null);
  return (
    <div className="space-y-4" data-testid="evolucao-paciente">
      <section className="card p-4">
        <div className="flex items-center justify-between"><span className="font-semibold">Última avaliação</span><span className="text-xs text-slate-500">{shortDate(last.date)}</span></div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <Stat label="Peso" value={last.weightKg} unit="kg" delta={d("weightKg")} downGood />
          <Stat label="Gordura" value={last.fatPct} unit="%" delta={d("fatPct")} downGood />
          <Stat label="Massa magra" value={last.leanKg} unit="kg" delta={d("leanKg")} downGood={false} />
          <Stat label="Massa gorda" value={last.fatKg} unit="kg" delta={d("fatKg")} downGood />
          <Stat label="Cintura" value={last.waistCm} unit="cm" delta={d("waistCm")} downGood />
          <Stat label="IMC" value={last.bmi} unit="" />
        </div>
        {pts.length > 1 && <p className="mt-2 text-[11px] text-slate-500">Diferença desde a primeira avaliação ({shortDate(first.date)}). {sorted.length} avaliações no total.</p>}
      </section>
      {pts.length > 1 && <section><h2 className="mb-2 text-base font-semibold">Gráficos</h2><EvolutionCharts compact points={pts.filter((p) => p.weightKg !== null || p.fatPct !== null || p.waistCm !== null)} /></section>}
      <section className="card p-4">
        <h2 className="mb-2 text-base font-semibold">{sorted.length > 1 ? "Primeira × última avaliação" : "Sua avaliação"}</h2>
        <ComparisonView c={{ ...firstLast, points: [] }} testId="quadro-paciente" footnote="Diferença entre a primeira e a última avaliação." />
      </section>
      <section className="card p-4">
        <h2 className="mb-2 text-base font-semibold">Histórico</h2>
        <table className="num w-full text-sm">
          <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-semibold">Data</th><th className="text-right font-semibold">Peso</th><th className="text-right font-semibold">% gordura</th><th className="text-right font-semibold">Cintura</th></tr></thead>
          <tbody>{[...pts].reverse().map((p, i) => <tr key={i} className="border-t border-navy-900/[0.06]"><td className="py-1">{shortDate(p.date)}</td><td className="text-right">{p.weightKg == null ? "—" : `${fmt(p.weightKg, 1)} kg`}</td><td className="text-right">{p.fatPct == null ? "—" : `${fmt(p.fatPct, 1)}%`}</td><td className="text-right">{p.waistCm == null ? "—" : `${fmt(p.waistCm, 1)} cm`}</td></tr>)}</tbody>
        </table>
      </section>
      <p className="text-center text-[11px] text-slate-500">Somente visualização. As avaliações são registradas pelo seu nutricionista.</p>
    </div>
  );
}

function Plano({ t }: { t: Today }) {
  if (!t.plan) return <p className="text-sm">Plano ainda não publicado.</p>;
  const doc = t.plan.document;
  return (
    <div className="space-y-4" data-testid="plano-paciente">
      <div className="flex items-center justify-between text-xs text-slate-500"><span>Versão {t.plan.versionNumber} · desde {new Date(t.plan.validFrom + "T12:00").toLocaleDateString("pt-BR")}</span><a className="btn" href={`/api/pdf/${t.plan.id}`} target="_blank">Baixar PDF</a></div>
      {doc.days.map((d) => (
        <section key={d.id}>
          <h2 className="mb-1 text-base font-semibold">{d.name}</h2>
          {doc.showNutrientsToPatient && t.plan!.totalsByDay[d.id] && <MacroLine t={t.plan!.totalsByDay[d.id]} className="mb-2" />}
          {sortSlots(d.slots).map((s) => (
            <div key={s.id} className="mb-2 card p-3" data-testid="slot-paciente" data-slot={s.label}>
              <div className="flex justify-between"><b>{s.time} · {s.label}</b>{doc.showNutrientsToPatient && <span className="text-xs text-slate-500">{fmt(computeSlot(s).energy_kcal.value)} kcal</span>}</div>
              {s.options.map((o, idx) => (
                <div key={o.id} className={idx ? "mt-2 border-t border-dashed border-slate-300 pt-2" : ""}>
                  {s.options.length > 1 && <div className="text-xs font-semibold text-brand-800">{idx === 0 ? "Opção 1" : `ou Opção ${idx + 1} (substituição)`}: {o.name}</div>}
                  <ul className="text-sm">{o.items.map((i) => { const x = itemText(i); return <li key={i.id} className="flex justify-between gap-2"><span className="whitespace-pre-line">{x.text}</span>{x.quantity && <b className="num shrink-0" data-testid="qtd">{x.quantity}</b>}</li>; })}</ul>
                  {o.notes && <p className="text-xs text-slate-500">{o.notes}</p>}
                </div>
              ))}
              {s.notes && <p className="mt-1 text-xs text-slate-600" data-testid="obs-refeicao"><b>Observação:</b> {s.notes}</p>}
            </div>
          ))}
        </section>
      ))}
      {doc.guidance && <section className="rounded-2xl bg-white/50 p-3 text-sm"><b>Orientações</b><p className="whitespace-pre-wrap">{doc.guidance}</p></section>}
    </div>
  );
}


function Compras({ t }: { t: Today }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const doc = t.plan?.document;
  useEffect(() => { if (doc) setCounts(Object.fromEntries(doc.days.map((d) => [d.id, d.weekdays.length || 7]))); }, [doc]);
  const list = useMemo(() => (doc ? shoppingList(doc, counts) : []), [doc, counts]);
  if (!doc) return <p className="text-sm">Plano ainda não publicado.</p>;
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">Lista de compras (1 semana)</div>
      {doc.days.map((d) => <label key={d.id} className="flex items-center justify-between text-sm">{d.name}: <NumberInput integer className="input w-16" aria-label={`Dias de ${d.name}`} value={counts[d.id] ?? 0} onValue={(v) => setCounts({ ...counts, [d.id]: v ?? 0 })} /> dias</label>)}
      <ul className="divide-y divide-navy-900/[0.06] text-sm">{list.map((l) => <li key={l.foodId} className="flex justify-between py-1"><span>{l.name}</span><b className="num">{l.grams >= 1000 ? `${fmt(l.grams / 1000, 2)} kg` : `${fmt(l.grams)} g`}</b></li>)}</ul>
      <p className="text-[11px] text-slate-500">Considera a opção principal de cada refeição e expande receitas em ingredientes.</p>
    </div>
  );
}
