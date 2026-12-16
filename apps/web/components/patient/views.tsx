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
    ["Exercício (anotações)", data.exerciseNotes ?? ""],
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
      {rows.filter(([, v]) => v && v.trim()).map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-slate-500">{k}</dt><dd className="whitespace-pre-line text-slate-800">{v}</dd></div>)}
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
      <p className="mt-2 text-[11px] text-slate-500">{t.method === "manual" ? t.formula ?? "Cálculo manual" : `${t.formula}${t.activityFactor ? ` × ${fmt(t.activityFactor, 3)}` : ""}${t.adjustmentKcal ? ` · ajuste ${sign(t.adjustmentKcal, 0)} kcal` : ""}`}</p>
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
            {day.meals.map((m) => <li key={m.time + m.label} className="flex items-center gap-3 px-3 py-1.5 text-sm"><span className="num w-11 shrink-0 text-xs font-semibold text-slate-500">{m.time || "—"}</span><span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3"><span className="font-medium sm:w-32 sm:shrink-0">{m.label}</span><span className="min-w-0 text-slate-600 sm:truncate">{m.main}</span></span>{m.alternatives > 0 && <span className="chip shrink-0">+{m.alternatives}<span className="hidden sm:inline">&nbsp;{m.alternatives > 1 ? "opções" : "opção"}</span></span>}</li>)}
          </ul>
        </div>
      ))}
    </>
  );
}

/* ---------- Resumo (aba Resumo): só o essencial de cada passo do dia ---------- */

const joinNonEmpty = (xs: (string | null | undefined)[], sep = " · ") => xs.map((x) => (x ?? "").trim()).filter(Boolean).join(sep);

/** Anamnese em poucas linhas: objetivo, treino, saúde e restrições. */
export function AnamneseResumo({ data }: { data: Anamnesis }) {
  const rows: [string, string][] = [
    ["Objetivo", data.objective],
    ["Treino", data.exercise.filter((x) => x.modality).map((x) => `${x.modality}${x.frequencyPerWeek ? ` ${x.frequencyPerWeek}x/sem` : ""}`).join(", ") + (data.exerciseNotes ? `${data.exercise.some((x) => x.modality) ? " · " : ""}${data.exerciseNotes}` : "")],
    ["Saúde", joinNonEmpty([data.conditions, data.medications])],
    ["Suplementos", data.supplements],
    ["Restrições", joinNonEmpty([data.allergies.join(", "), data.intolerances.join(", ")], "; ")],
    ["Aversões", data.aversions.join(", ")],
    ["Anotações", data.freeNotes],
  ];
  const shown = rows.filter(([, v]) => v && v.trim());
  if (!shown.length) return <p className="text-sm text-slate-500">Anamnese registrada, sem campos preenchidos.</p>;
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[110px_1fr]" data-testid="resumo-anamnese">
      {shown.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-slate-500">{k}</dt><dd className="line-clamp-2 text-slate-800">{v}</dd></div>)}
    </dl>
  );
}

export type CompositionData = { bmi: number | null; bmiClass: string | null; fatPct: number | null; leanPct: number | null; fatKg: number | null; leanKg: number | null; skinfoldSumMm: number | null; methodLabel: string };
/** Avaliação física: apenas as métricas do resultado. */
export function AvaliacaoResumo({ weightKg, c, method }: { weightKg: number | null; c: CompositionData | null; method: string | null }) {
  const cell = (label: string, value: string, id: string) => (
    <div className="rounded-xl bg-white/70 p-2" data-testid={id}><div className="text-[11px] font-semibold text-slate-500">{label}</div><div className="num text-[15px] font-bold">{value}</div></div>
  );
  const v = (x: number | null | undefined, d: number, u: string) => (x == null ? "—" : `${fmt(x, d)}${u}`);
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cell("Peso", v(weightKg, 1, " kg"), "rs-peso")}
        {cell("IMC", c?.bmi ? `${fmt(c.bmi, 1)}${c.bmiClass ? ` · ${c.bmiClass}` : ""}` : "—", "rs-imc")}
        {cell("% Massa gorda", v(c?.fatPct, 1, "%"), "rs-pct-mg")}
        {cell("% Massa magra", v(c?.leanPct, 1, "%"), "rs-pct-mm")}
        {cell("Massa gorda", v(c?.fatKg, 1, " kg"), "rs-kg-mg")}
        {cell("Massa magra", v(c?.leanKg, 1, " kg"), "rs-kg-mm")}
        {cell("Soma de dobras", v(c?.skinfoldSumMm, 1, " mm"), "rs-soma")}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{c?.methodLabel && c.methodLabel !== "Não avaliada" ? c.methodLabel : method ?? "Sem composição corporal"}</p>
    </>
  );
}

/** Gasto energético: fórmula, nível de atividade e resultado. */
export function GastoResumo({ t }: { t: TargetSummaryData & { activityLevel?: string | null } }) {
  const manual = t.method === "manual";
  return (
    <>
      <dl className="mb-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[130px_1fr]">
        <dt className="font-semibold text-slate-500">Fórmula</dt><dd data-testid="rs-formula">{manual ? t.formula ?? "Cálculo manual" : t.formula ?? "—"}</dd>
        {!manual && <><dt className="font-semibold text-slate-500">Nível de atividade</dt><dd data-testid="rs-atividade">{t.activityLevel ? `${t.activityLevel}${t.activityFactor ? ` (× ${fmt(t.activityFactor, 3)})` : ""}` : t.activityFactor ? `× ${fmt(t.activityFactor, 3)}` : "—"}</dd></>}
        {!!t.adjustmentKcal && <><dt className="font-semibold text-slate-500">Ajuste</dt><dd>{sign(t.adjustmentKcal, 0)} kcal</dd></>}
      </dl>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="TMB" value={t.bmrKcal} unit="kcal" digits={0} />
        <Stat label="GET" value={t.teeKcal} unit="kcal" digits={0} />
        <Stat label="Meta" value={t.targetKcal} unit="kcal" digits={0} strong />
      </div>
    </>
  );
}

/** Plano alimentar: calorias e macros de cada dia do plano. */
export function PlanoResumo({ days }: { days: DietDay[] }) {
  return (
    <div className="grid gap-2">
      {days.map((d) => (
        <div key={d.name} className="rounded-xl bg-white/60 p-2" data-testid="rs-plano-dia">
          {days.length > 1 && <div className="mb-1 text-xs font-semibold text-slate-600">{d.name}</div>}
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            <Stat label="Calorias" value={d.kcal} unit="kcal" digits={0} strong />
            <Stat label="Proteína" value={d.protein} unit="g" digits={0} />
            <Stat label="Carboidrato" value={d.carb} unit="g" digits={0} />
            <Stat label="Gordura" value={d.fat} unit="g" digits={0} />
          </div>
        </div>
      ))}
    </div>
  );
}
