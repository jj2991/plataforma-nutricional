"use client";
/** Blocos de leitura usados na consulta e nas linhas do tempo de cada aba. */
import { NUTRIENTS, fmt, type Anamnesis, type MacroKey } from "@porcao/core";

export const sign = (v: number | null, digits = 1) => (v === null ? "" : `${v > 0 ? "+" : ""}${fmt(v, digits)}`);

export function Stat({ label, value, unit, delta, goodDown, digits = 1, strong }: { label: string; value: number | null; unit: string; delta?: number | null; goodDown?: boolean; digits?: number; strong?: boolean }) {
  const good = delta == null || delta === 0 ? null : (delta < 0) === !!goodDown;
  return (
    <div className="rounded-xl bg-white/70 p-2">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className={`num text-[17px] font-bold ${strong ? "text-brand-700" : ""}`}>{value == null ? "—" : fmt(value, digits)} <span className="text-[11px] font-medium text-slate-500">{value == null ? "" : unit}</span></div>
      {delta != null && <div className={`num text-[11px] font-semibold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{sign(delta, digits)} {unit}</div>}
    </div>
  );
}

export function AnamneseView({ data }: { data: Anamnesis }) {
  const rows: [string, string][] = [
    ["Objetivo", data.objective],
    ["Exercício", data.exercise.filter((x) => x.modality).map((x) => `${x.modality}${x.frequencyPerWeek ? ` ${x.frequencyPerWeek}x/sem` : ""}${x.durationMin ? ` · ${x.durationMin} min` : ""}${x.notes ? ` (${x.notes})` : ""}`).join("; ")],
    ["Patologias", data.conditions],
    ["Medicamentos", data.medications],
    ["Intestino", [data.bowel.timesPerWeek != null ? `${data.bowel.timesPerWeek}x/semana` : "", data.bowel.notes].filter(Boolean).join(" · ")],
    ["Suplementos", data.supplements],
    ["Alergias", data.allergies.join(", ")],
    ["Intolerâncias", data.intolerances.join(", ")],
    ["Não gosta", data.aversions.join(", ")],
    ["Observações", data.freeNotes],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[130px_1fr] sm:gap-y-1.5 [&_dd]:mb-1.5 sm:[&_dd]:mb-0">
      {rows.filter(([, v]) => v && v.trim()).map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-slate-500">{k}</dt><dd className="text-slate-800">{v}</dd></div>)}
    </dl>
  );
}

export type AssessmentSummaryData = { status: string; method: string | null; weightKg: number | null; bmi: number | null; fatPct: number | null; leanKg: number | null; waistCm: number | null; delta: { weightKg: number | null; fatPct: number | null; leanKg: number | null; waistCm: number | null } | null };
export function AssessmentView({ a }: { a: AssessmentSummaryData }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Peso" value={a.weightKg} unit="kg" delta={a.delta?.weightKg} goodDown />
        <Stat label="% de gordura" value={a.fatPct} unit="%" delta={a.delta?.fatPct} goodDown />
        <Stat label="Massa magra" value={a.leanKg} unit="kg" delta={a.delta?.leanKg} />
        <Stat label="Cintura" value={a.waistCm} unit="cm" delta={a.delta?.waistCm} goodDown />
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{a.method ?? "Sem composição corporal"}{a.bmi ? ` · IMC ${fmt(a.bmi, 1)}` : ""}{a.status === "parcial" ? " · avaliação parcial" : ""}{a.delta ? " · variação desde a avaliação anterior" : ""}</p>
    </>
  );
}

export type TargetSummaryData = { method: string; formula: string | null; bmrKcal: number | null; teeKcal: number | null; activityFactor: number | null; adjustmentKcal: number | null; targetKcal: number; macros: { key: MacroKey; gPerDay: number; gPerKg: number }[] };
export function TargetView({ t }: { t: TargetSummaryData }) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="TMB" value={t.bmrKcal} unit="kcal" digits={0} />
        <Stat label="GET" value={t.teeKcal} unit="kcal" digits={0} />
        <Stat label="Meta" value={t.targetKcal} unit="kcal" digits={0} strong />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">{t.macros.map((m) => <span key={m.key} className="chip">{NUTRIENTS[m.key].label}: {fmt(m.gPerDay)} g · {fmt(m.gPerKg, 1)} g/kg</span>)}</div>
      <p className="mt-2 text-[11px] text-slate-500">{t.method === "manual" ? "Meta manual" : `${t.formula}${t.activityFactor ? ` × ${fmt(t.activityFactor, 3)}` : ""}${t.adjustmentKcal ? ` · ajuste ${sign(t.adjustmentKcal, 0)} kcal` : ""}`}</p>
    </>
  );
}

export type DietDay = { name: string; kcal: number | null; protein: number | null; carb: number | null; fat: number | null; meals: { time: string; label: string; main: string; alternatives: number }[] };
export function DietView({ days }: { days: DietDay[] }) {
  return (
    <>
      {days.map((day) => (
        <div key={day.name} className="mb-2 last:mb-0">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2"><b className="text-sm">{day.name}</b><span className="num text-xs text-slate-600">{fmt(day.kcal)} kcal · P {fmt(day.protein)} g · C {fmt(day.carb)} g · G {fmt(day.fat)} g</span></div>
          <ul className="divide-y divide-navy-900/[0.06] rounded-xl bg-white/50">
            {day.meals.map((m) => <li key={m.time + m.label} className="flex items-center gap-3 px-3 py-1.5 text-sm"><span className="num w-11 shrink-0 text-xs font-semibold text-slate-500">{m.time}</span><span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3"><span className="font-medium sm:w-32 sm:shrink-0">{m.label}</span><span className="min-w-0 text-slate-600 sm:truncate">{m.main}</span></span>{m.alternatives > 0 && <span className="chip shrink-0">+{m.alternatives}<span className="hidden sm:inline">&nbsp;{m.alternatives > 1 ? "opções" : "opção"}</span></span>}</li>)}
          </ul>
        </div>
      ))}
    </>
  );
}
