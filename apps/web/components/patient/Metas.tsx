"use client";
import { useEffect, useMemo, useState } from "react";
import { ACTIVITY_LEVELS, FORMULAS, INJURY_FACTORS, MACRO_KEYS, MACRO_MODE_LABEL, MACRO_MODES, NUTRIENTS, PHYSICAL_ACTIVITIES, calculateEnergy, fmt, redistributeRemaining, resolveTargets, type ActivityEntry, type ActivityLevelId, type MacroKey, type MacroMode, type TargetInput, type EnergyCalculation, manualEnergyLabel, type ManualEnergy } from "@porcao/core";
import { Pencil, Trash2 } from "lucide-react";
import { findFormula, compositionSummary, ageOn, AVERAGE_ID, calculateEnergyAverage, energyFormulaLabel, PREGNANCY_REFERENCES, type PregnancyReference } from "@porcao/core";
import { api } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";
import { NumberInput } from "../NumberInput";
import { useConfirm } from "../ConfirmDialog";
import { Timeline } from "./Timeline";
import { TargetView } from "./views";
import type { PatientInfo } from "./PatientChart";

type LeanSource = { date: string; weightKg: number | null; heightCm: number | null; method: string | null; skinfolds: Record<string, number | null>; circumferences: Record<string, { value?: number | null }>; bioimpedance: { bodyFatPct?: number } | null; result: { imported?: { bodyFatPct?: number } } | null };
/** Massa magra (kg) de uma avaliação, pelo mesmo cálculo da aba Avaliação física. */
function leanOf(a: LeanSource, p: PatientInfo): number | null {
  try {
    return compositionSummary({ sex: p.sex, ageYears: p.birthDate ? ageOn(p.birthDate, new Date(a.date + "T12:00")) : null, knownFatPct: a.result?.imported?.bodyFatPct ?? null, weightKg: a.weightKg, heightCm: a.heightCm, method: a.method, skinfolds: a.skinfolds, abdomenCm: a.circumferences?.abdomen?.value ?? null, bioFatPct: a.bioimpedance?.bodyFatPct ?? null }).leanKg;
  } catch { return null; }
}

function MetaForm({ patient, date: initialDate, onSaved, edit, onCancel }: { patient: PatientInfo; date: string; onSaved: (msg: string) => void; edit?: SavedTarget; onCancel?: () => void }) {
  const e0 = edit?.energy;
  const [date, setDate] = useState(edit ? dayOf(edit.createdAt) : initialDate);
  const formulas = FORMULAS.filter((x) => !x.hidden);
  const [level, setLevel] = useState<ActivityLevelId>(e0?.activityLevel ?? "moderada");
  const [useInjury, setUseInjury] = useState(!!e0?.injuryFactor && e0.injuryFactor > 1); const [injury, setInjury] = useState(String(e0?.injuryFactor && e0.injuryFactor > 1 ? e0.injuryFactor : 1.2));
  const [acts, setActs] = useState<(ActivityEntry & { key: number })[]>(() => (e0?.activities ?? []).map(({ kcalPerDay: _k, ...a }, i) => ({ ...a, key: i + 1 })));
  // Novo cálculo começa sempre em "Calcular por fórmula"
  const [method, setMethod] = useState<"manual" | "formula">(e0?.method ?? "formula");
  const m0 = e0?.manual;
  const [manualMode, setManualMode] = useState<ManualEnergy["mode"]>(m0?.mode ?? "kcal");
  const [kpk, setKpk] = useState(m0?.mode === "regra_bolso" ? numToInput(m0.kcalPerKg) : "30");
  const [gkg, setGkg] = useState(m0?.mode === "g_kg" ? { p: numToInput(m0.proteinGPerKg), c: numToInput(m0.carbohydrateGPerKg), f: numToInput(m0.lipidsGPerKg) } : { p: "2", c: "4", f: "1" });
  const [kcal, setKcal] = useState(edit ? String(Math.round(edit.input.energyKcal)) : "2000");
  const [fid, setFid] = useState(e0?.formulaId ?? "harris_benedict_1919");
  // Média de fórmulas: quais entram na comparação (padrão: as que usam sexo, idade, peso e altura)
  const [avgIds, setAvgIds] = useState<string[]>(e0?.average?.map((x) => x.formulaId) ?? ["harris_benedict_1919", "mifflin_st_jeor", "henry_rees_1991", "schofield_1985"]);
  // Gestante (só pacientes do sexo feminino)
  const [preg, setPreg] = useState<{ on: boolean; trimester: 1 | 2 | 3; reference: PregnancyReference }>({ on: !!e0?.pregnancy, trimester: e0?.pregnancy?.trimester ?? 2, reference: e0?.pregnancy?.reference ?? "iom_2005" });
  const [adj, setAdj] = useState(e0?.adjustmentKcal ? numToInput(e0.adjustmentKcal) : "0"); const [ffm, setFfm] = useState(e0?.params?.fatFreeMassKg ? numToInput(e0.params.fatFreeMassKg) : "");
  const [weight, setWeight] = useState<{ kg: string; date: string | null; note: string }>(edit ? { kg: numToInput(edit.input.referenceWeightKg), date: edit.input.referenceWeightDate ?? null, note: edit.input.referenceWeightNote ?? "peso atual" } : { kg: "", date: null, note: "peso atual" });
  const [heightM, setHeightM] = useState("");
  const [lastLean, setLastLean] = useState<{ kg: number; date: string } | null>(null);
  const height = heightM ? (parseNum(heightM) ?? 0) * 100 || null : null;
  const [macros, setMacros] = useState<TargetInput["macros"]>(edit?.input.macros ?? { protein_g: { mode: "g_per_kg", value: 2 } });
  const [saved, setSaved] = useState<{ createdAt: string; energy: { method: string; bmrKcal?: number; teeKcal?: number; targetKcal: number; formulaId?: string } } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    api(`/patients/${patient.id}/assessments`).then((l) => { const a = [...l].reverse().find((x: { weightKg: number | null }) => x.weightKg); if (a && !edit) { setWeight((w) => ({ ...w, kg: numToInput(a.weightKg), date: a.date })); } const h = [...l].reverse().find((x: { heightCm: number | null }) => x.heightCm); if (h) setHeightM(maskHeight(String(Math.round(h.heightCm))));
      // Massa livre de gordura (massa magra) da avaliação mais recente que tem composição corporal
      for (const x of [...l].reverse() as LeanSource[]) { const kg = leanOf(x, patient); if (kg != null) { setLastLean({ kg, date: x.date }); break; } } });
    if (!edit) api(`/patients/${patient.id}/target`).then((t) => { if (t) { setSaved(t); setMacros(t.input.macros); setKcal(String(Math.round(t.input.energyKcal))); } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const isAvg = fid === AVERAGE_ID;
  const f = formulas.find((x) => x.id === fid);
  const needsFfm = isAvg ? avgIds.some((id) => findFormula(id)?.params.includes("fatFreeMassKg")) : !!f?.params.includes("fatFreeMassKg");
  const wKg = parseNum(weight.kg) ?? 0;
  const params = { sex: patient.sex, ageYears: patient.age, weightKg: wKg, heightCm: height ?? NaN, fatFreeMassKg: parseNum(ffm) };
  const energyOpts = { activityLevel: level, injuryFactor: useInjury ? Number(injury) : 1, activities: acts.map(({ key, ...a }) => a), adjustmentKcal: parseNum(adj) ?? 0,
    pregnancy: patient.sex === "F" && preg.on ? { trimester: preg.trimester, reference: preg.reference } : null };
  const calc = useMemo(() => {
    if (method !== "formula") return null;
    if (!params.sex || params.ageYears == null) return { ok: false as const, error: "Complete o sexo e a data de nascimento no cadastro para usar as fórmulas." };
    const p = { ...params, sex: params.sex, ageYears: params.ageYears };
    try { return { ok: true as const, r: isAvg ? calculateEnergyAverage(avgIds, p, energyOpts) : calculateEnergy(fid, p, energyOpts) }; } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  }, [method, fid, isAvg, avgIds.join(), JSON.stringify(params), JSON.stringify(energyOpts)]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Resultado de cada fórmula com os mesmos dados (tabela da média) */
  const each = useMemo(() => {
    if (method !== "formula" || !isAvg || !params.sex || params.ageYears == null) return [];
    const p = { ...params, sex: params.sex, ageYears: params.ageYears };
    return formulas.map((x) => { try { const r = calculateEnergy(x.id, p, { ...energyOpts, adjustmentKcal: 0 }); return { f: x, bmr: r.bmrKcal ?? null, tee: r.teeKcal ?? null, error: "" }; } catch (e) { return { f: x, bmr: null, tee: null, error: (e as Error).message }; } });
  }, [method, isAvg, JSON.stringify(params), JSON.stringify(energyOpts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = { p: parseNum(gkg.p) ?? 0, c: parseNum(gkg.c) ?? 0, f: parseNum(gkg.f) ?? 0 };
  const manual: ManualEnergy = manualMode === "regra_bolso" ? { mode: "regra_bolso", kcalPerKg: parseNum(kpk) ?? 0, weightKg: wKg }
    : manualMode === "g_kg" ? { mode: "g_kg", proteinGPerKg: g.p, carbohydrateGPerKg: g.c, lipidsGPerKg: g.f, weightKg: wKg } : { mode: "kcal" };
  const manualKcal = manualMode === "regra_bolso" ? (parseNum(kpk) ?? 0) * wKg : manualMode === "g_kg" ? (g.p * 4 + g.c * 4 + g.f * 9) * wKg : parseNum(kcal);
  const energy = method === "manual" ? manualKcal : calc?.ok ? calc.r.targetKcal : null;
  // Gramas por quilo: os macros seguem as gramas escolhidas
  useEffect(() => {
    if (method === "manual" && manualMode === "g_kg") setMacros({ protein_g: { mode: "g_per_kg", value: g.p }, carbohydrate_g: { mode: "g_per_kg", value: g.c }, lipids_g: { mode: "g_per_kg", value: g.f } });
  }, [method, manualMode, g.p, g.c, g.f]); // eslint-disable-line react-hooks/exhaustive-deps
  const input: TargetInput = { energyKcal: energy ?? 0, referenceWeightKg: wKg || 0, referenceWeightDate: weight.date, referenceWeightNote: weight.note, macros };
  const resolved = input.energyKcal > 0 && input.referenceWeightKg > 0 ? resolveTargets(input) : null;

  async function save() {
    setMsg("");
    try {
      const body = method === "manual"
        ? { method, energyKcal: energy, manual, input }
        : { method, formulaId: fid, formulaIds: isAvg ? avgIds : undefined, ...energyOpts, params, input };
      const t = await api(`/patients/${patient.id}/target`, { body: { ...body, date, editId: edit?.id } });
      setSaved(t); setKcal(String(Math.round(t.input.energyKcal))); setMethod("manual" === t.energy.method ? "manual" : "formula");
      onSaved(`Salvo: meta de ${fmt(t.input.energyKcal)} kcal`);
    } catch (e) { setMsg((e as Error).message); }
  }
  const setMacro = (k: MacroKey, mode: MacroMode, value: number) => setMacros({ ...macros, [k]: { mode, value } });

  const saveRow = <div className="flex flex-wrap items-center gap-2"><button className="btn-primary" onClick={save} disabled={!energy}>{edit ? "Salvar alterações" : "Salvar gasto energético"}</button>{onCancel && <button className="btn" onClick={onCancel}>Cancelar</button>} {msg && <span className="text-sm">{msg}</span>}</div>;
  const opt = (v: "formula" | "manual", label: string) => <button type="button" role="radio" aria-checked={method === v} aria-label={label} className={method === v ? "tab-active flex-1" : "tab flex-1"} onClick={() => setMethod(v)}>{label}</button>;
  const mOpt = (v: ManualEnergy["mode"], label: string, hint: string) => (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl p-2 text-sm transition ${manualMode === v ? "bg-brand-50 ring-1 ring-brand-500/40" : "hover:bg-white/60"}`}>
      <input type="radio" name="manual-modo" className="mt-[3px] shrink-0" checked={manualMode === v} onChange={() => setManualMode(v)} />
      <span><b>{label}</b><span className="block text-xs text-slate-500">{hint}</span></span>
    </label>
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="card space-y-3 p-4" data-testid="metas">
        <h3 className="text-sm font-semibold">Gasto energético</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="dados-base">
          <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="mt-date">Data</label><input id="mt-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="label" htmlFor="mt-w">Peso atual (kg)</label><input id="mt-w" className="input" inputMode="decimal" value={weight.kg} onChange={(e) => setWeight({ ...weight, kg: e.target.value, date: null })} /></div>
          <div><label className="label" htmlFor="mt-h">Altura (m)</label><input id="mt-h" className="input" inputMode="numeric" placeholder="1,75" value={heightM} onChange={(e) => setHeightM(maskHeight(e.target.value))} /></div>
        </div>
        <p className="-mt-1 text-[11px] text-slate-500">{weight.date ? `Peso e altura da última avaliação (${new Date(weight.date + "T12:00").toLocaleDateString("pt-BR")}).` : "Peso informado manualmente."}</p>
        <div className="segmented flex" role="radiogroup" aria-label="Como calcular">{opt("formula", "Calcular por fórmula")}{opt("manual", "Cálculo manual")}</div>
        {method === "manual" ? (
          <div className="space-y-3" data-testid="calculo-manual">
            <div className="space-y-1">
              {mOpt("kcal", "Valor direto", "Você informa as kcal/dia.")}
              {mOpt("regra_bolso", "Regra de bolso", "kcal por quilo × peso atual.")}
              {mOpt("g_kg", "Gramas por quilo", "Proteína, carboidrato e gordura em g/kg; as calorias saem da soma.")}
            </div>
            {manualMode === "kcal" && <div><label className="label" htmlFor="mt-kcal">Meta calórica prescrita (kcal/dia)</label><input id="mt-kcal" className="input" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} /></div>}
            {manualMode === "regra_bolso" && <div><label className="label" htmlFor="mt-kpk">kcal por quilo de peso</label><input id="mt-kpk" className="input" inputMode="decimal" placeholder="30" value={kpk} onChange={(e) => setKpk(e.target.value)} />
              <p className="mt-1 text-[11px] text-slate-500">Referência comum: 25 a 35 kcal/kg/dia, ajustada ao objetivo e ao treino.</p></div>}
            {manualMode === "g_kg" && <div className="grid grid-cols-3 gap-2">
              <div><label className="label" htmlFor="mt-gp">Proteína (g/kg)</label><input id="mt-gp" className="input" inputMode="decimal" value={gkg.p} onChange={(e) => setGkg({ ...gkg, p: e.target.value })} /></div>
              <div><label className="label" htmlFor="mt-gc">Carboidrato (g/kg)</label><input id="mt-gc" className="input" inputMode="decimal" value={gkg.c} onChange={(e) => setGkg({ ...gkg, c: e.target.value })} /></div>
              <div><label className="label" htmlFor="mt-gf">Gordura (g/kg)</label><input id="mt-gf" className="input" inputMode="decimal" value={gkg.f} onChange={(e) => setGkg({ ...gkg, f: e.target.value })} /></div>
            </div>}
          </div>
        ) : (
          <div className="space-y-3">
            <div><label className="label" htmlFor="mt-f">Protocolo</label>
              <select id="mt-f" className="input" value={fid} onChange={(e) => setFid(e.target.value)} aria-label="Fórmula">{formulas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value={AVERAGE_ID}>Comparar fórmulas e usar a média</option></select></div>
            {f && <p className="text-[11px] text-slate-500">{f.source} · Público: {f.population} · {f.units}</p>}
            {isAvg && <p className="text-[11px] text-slate-500">Marque ao lado, no Resultado, as fórmulas que entram na média. Todas usam o mesmo nível de atividade, injúria, atividades físicas{patient.sex === "F" ? " e gestação" : ""}; o ajuste é aplicado depois da média.</p>}
            {patient.sex === "F" && (
              <div className="rounded-xl bg-white/50 p-2" data-testid="gestante">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={preg.on} onChange={(e) => setPreg({ ...preg, on: e.target.checked })} data-testid="gestante-check" /> Gestante</label>
                {preg.on && <div className="mt-2 grid gap-2 sm:grid-cols-[130px_1fr]">
                  <div><label className="label" htmlFor="mt-tri">Trimestre</label><select id="mt-tri" className="input" value={preg.trimester} onChange={(e) => setPreg({ ...preg, trimester: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>1º trimestre</option><option value={2}>2º trimestre</option><option value={3}>3º trimestre</option></select></div>
                  <div><label className="label" htmlFor="mt-pref">Adicional da gestação</label><select id="mt-pref" className="input" value={preg.reference} onChange={(e) => setPreg({ ...preg, reference: e.target.value as PregnancyReference })}>{PREGNANCY_REFERENCES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                  <p className="text-[11px] text-slate-500 sm:col-span-2">Use o <b>peso pré-gestacional</b> no campo de peso. O adicional do trimestre é somado ao GET. {PREGNANCY_REFERENCES.find((r) => r.id === preg.reference)?.source}</p>
                </div>}
              </div>
            )}
            <fieldset>
              <legend className="label">Nível de atividade</legend>
              <div className="space-y-1">
                {ACTIVITY_LEVELS.map((a) => (
                  <label key={a.id} className={`flex cursor-pointer items-start gap-2.5 rounded-xl p-2 text-sm transition ${level === a.id ? "bg-brand-50 ring-1 ring-brand-500/40" : "hover:bg-white/60"}`}>
                    <input type="radio" name="nivel" className="mt-[3px] shrink-0" checked={level === a.id} onChange={() => setLevel(a.id)} />
                    <span><b>{a.label}</b> <span className="num text-slate-500">({fmt(a.factor, 3)})</span><span className="block text-xs text-slate-500">{a.description}</span></span>
                  </label>
                ))}
              </div>
              {f?.kind === "GET" && <p className="mt-1 text-[11px] text-slate-500">No EER (2023) o nível escolhido define a categoria de atividade da equação; o fator não multiplica.</p>}
            </fieldset>
            <div>
              <div className="label">Atividades físicas (somam ao GET)</div>
              {acts.length === 0 && <p className="ml-1 text-xs text-slate-500">Nenhuma atividade física adicionada.</p>}
              {acts.map((a, i) => (
                <div key={a.key} className="mb-1 grid grid-cols-[1fr_70px_70px_auto] items-center gap-1 text-sm">
                  <select className="input" aria-label="Atividade" value={a.activityId} onChange={(e) => { const x = PHYSICAL_ACTIVITIES.find((p) => p.id === e.target.value)!; setActs(acts.map((y, j) => (j === i ? { ...y, activityId: x.id, label: x.label, met: x.met } : y))); }}>
                    {PHYSICAL_ACTIVITIES.map((p) => <option key={p.id} value={p.id}>{p.label} ({fmt(p.met, 1)} MET)</option>)}
                  </select>
                  <NumberInput integer aria-label="Minutos por sessão" title="min/sessão" value={a.minutesPerSession} onValue={(v) => setActs(acts.map((y, j) => (j === i ? { ...y, minutesPerSession: v ?? 0 } : y)))} />
                  <NumberInput aria-label="Vezes por semana" title="vezes/semana" value={a.sessionsPerWeek} onValue={(v) => setActs(acts.map((y, j) => (j === i ? { ...y, sessionsPerWeek: v ?? 0 } : y)))} />
                  <button className="btn-ghost text-red-600" onClick={() => setActs(acts.filter((_, j) => j !== i))}>Remover</button>
                </div>
              ))}
              <button className="btn-ghost" onClick={() => setActs([...acts, { key: Date.now(), activityId: PHYSICAL_ACTIVITIES[0].id, label: PHYSICAL_ACTIVITIES[0].label, met: PHYSICAL_ACTIVITIES[0].met, minutesPerSession: 60, sessionsPerWeek: 3 }])}>+ Atividade física</button>
              {acts.length > 0 && <p className="ml-1 text-[11px] text-slate-500">(MET − 1) × peso × horas por semana ÷ 7 — só o gasto acima do repouso. Ao somar atividades, prefira o nível Sedentário para não contar duas vezes.</p>}
            </div>
            <div className="grid grid-cols-2 items-start gap-2">
              <div>
                <span className="label">Fator de injúria</span>
                <label className="flex h-[42px] items-center gap-2 text-sm"><input type="checkbox" checked={useInjury} onChange={(e) => setUseInjury(e.target.checked)} /> Incluir</label>
                {useInjury && <select className="input mt-1" aria-label="Fator de injúria" value={injury} onChange={(e) => setInjury(e.target.value)}>{INJURY_FACTORS.filter((x) => x.factor > 1).map((x) => <option key={x.id} value={x.factor}>{x.label} ({fmt(x.factor, 1)})</option>)}</select>}
              </div>
              <div><label className="label" htmlFor="mt-adj">Ajuste (kcal)</label><input id="mt-adj" className="input" placeholder="ex.: -300" value={adj} onChange={(e) => setAdj(e.target.value)} /></div>
              {needsFfm && <div><label className="label" htmlFor="mt-ffm">Massa livre de gordura (kg)</label><input id="mt-ffm" className="input" inputMode="decimal" value={ffm} onChange={(e) => setFfm(e.target.value)} />
                <button type="button" className="btn-ghost mt-1 px-2 py-1 text-xs" disabled={!lastLean} data-testid="importar-mlg" onClick={() => lastLean && setFfm(numToInput(Math.round(lastLean.kg * 10) / 10))}
                  title={lastLean ? `Massa magra da avaliação de ${new Date(lastLean.date + "T12:00").toLocaleDateString("pt-BR")}` : "Nenhuma avaliação física com composição corporal"}>
                  {lastLean ? "Importar da última avaliação" : "Sem avaliação com massa magra"}</button>
                {lastLean && <p className="ml-2 text-[11px] text-slate-500">{fmt(lastLean.kg, 1)} kg em {new Date(lastLean.date + "T12:00").toLocaleDateString("pt-BR")}</p>}</div>}
            </div>
            <p className="text-[11px] text-slate-500">Dados usados: {patient.sex ? (patient.sex === "F" ? "feminino" : "masculino") : "sexo não informado"}, {patient.age != null ? `${patient.age} anos` : "idade não informada"}, {weight.kg || "?"} kg, {heightM || "?"} m.</p>
          </div>
        )}
        {saved && <div className="rounded-2xl bg-white/50 p-2 text-xs">Última meta salva em {new Date(saved.createdAt).toLocaleString("pt-BR")}: {saved.energy.method === "formula" ? `TMB ${fmt(saved.energy.bmrKcal)} kcal → GET ${fmt(saved.energy.teeKcal)} kcal → ` : ""}meta final <b>{fmt(saved.energy.targetKcal)} kcal</b></div>}
      </div>
      <div className="card space-y-3 p-4 lg:sticky lg:top-4" data-testid="lado-resultado">
        <h3 className="text-sm font-semibold">Resultado</h3>
        {method === "manual" ? <>
            <div className="rounded-2xl bg-white/60 p-3" data-testid="resultado-manual">
              
              {manualMode !== "kcal" && !wKg ? <p className="text-sm text-warn">Informe o peso atual.</p> : <>
                <div className="num text-xl font-bold text-brand-700">{energy ? `${fmt(energy)} kcal/dia` : "—"}</div>
                <div className="text-xs text-slate-500">{manualMode === "regra_bolso" ? `${kpk || "?"} kcal/kg × ${weight.kg || "?"} kg` : manualMode === "g_kg" ? `(${fmt(g.p * 4 * wKg)} kcal de proteína + ${fmt(g.c * 4 * wKg)} de carboidrato + ${fmt(g.f * 9 * wKg)} de gordura)` : "Meta prescrita"}</div>
              </>}
            </div>
        </> : <>
            <div className="rounded-2xl bg-white/60 p-3" data-testid="resultado-energia">
              
              {calc?.ok ? (
                <div className="grid grid-cols-3 gap-2">
                  <div title="Taxa metabólica basal"><div className="text-[11px] font-semibold text-slate-500">TMB</div><div className="num whitespace-nowrap text-base font-bold sm:text-xl">{calc.r.bmrKcal === null ? "—" : <>{fmt(calc.r.bmrKcal)}<span className="text-xs font-semibold"> kcal</span></>}</div><div className="text-[10px] text-slate-400">taxa metabólica basal</div></div>
                  <div title="Gasto energético total"><div className="text-[11px] font-semibold text-slate-500">GET</div><div className="num whitespace-nowrap text-base font-bold sm:text-xl" data-testid="get">{fmt(calc.r.teeKcal)}<span className="text-xs font-semibold"> kcal</span></div><div className="text-[10px] text-slate-400">gasto energético total</div></div>
                  <div><div className="text-[11px] font-semibold text-slate-500">Meta</div><div className="num whitespace-nowrap text-base font-bold sm:text-xl text-brand-700">{fmt(calc.r.targetKcal)}<span className="text-xs font-semibold"> kcal</span></div><div className="text-[10px] text-slate-400">GET + ajuste</div></div>
                  {!!calc.r.activitiesKcal && <div className="col-span-3 text-xs text-slate-500">Inclui {fmt(calc.r.activitiesKcal)} kcal/dia de atividades físicas.</div>}
                  {calc.r.pregnancy && <div className="col-span-3 text-xs text-slate-500" data-testid="adicional-gestante">Inclui +{fmt(calc.r.pregnancy.kcal)} kcal/dia da gestação ({calc.r.pregnancy.trimester}º trimestre).</div>}
                  {calc.r.warnings?.map((w) => <div key={w} className="col-span-3 text-xs text-warn">{w}</div>)}
                </div>
              ) : <p className="text-sm text-warn">{calc?.error}</p>}
            </div>
            {isAvg && (
              <div className="rounded-2xl bg-white/60 p-3" data-testid="comparar-formulas">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Comparar fórmulas</div>
                <table className="num w-full text-sm">
                  <thead><tr className="text-[11px] text-slate-500"><th className="py-1 text-left font-semibold">Fórmula</th><th className="px-2 text-right font-semibold">TMB</th><th className="text-right font-semibold">GET</th></tr></thead>
                  <tbody>{each.map(({ f: x, bmr, tee, error }) => {
                    const on = avgIds.includes(x.id);
                    return (
                      <tr key={x.id} className={`border-t border-navy-900/[0.06] ${error ? "text-slate-400" : ""}`} title={error || undefined}>
                        <td className="py-1"><label className="flex items-center gap-2"><input type="checkbox" checked={on && !error} disabled={!!error} onChange={(e) => setAvgIds(e.target.checked ? [...avgIds, x.id] : avgIds.filter((y) => y !== x.id))} aria-label={`Incluir ${x.name} na média`} />{x.name}</label></td>
                        <td className="px-2 text-right">{bmr == null ? "—" : fmt(bmr)}</td>
                        <td className="text-right">{tee == null ? (error ? "faltam dados" : "—") : fmt(tee)}</td>
                      </tr>
                    );
                  })}</tbody>
                  {calc?.ok && <tfoot><tr className="border-t-2 border-navy-900/10 font-bold"><td className="py-1">Média ({calc.r.average?.length ?? 0})</td><td className="px-2 text-right">{calc.r.bmrKcal == null ? "—" : fmt(calc.r.bmrKcal)}</td><td className="text-right text-brand-700" data-testid="media-get">{fmt(calc.r.teeKcal)}</td></tr></tfoot>}
                </table>
                <p className="mt-1 text-[11px] text-slate-500">Valores em kcal/dia. Fórmulas sem os dados necessários (ex.: massa livre de gordura) ficam de fora até você preencher.</p>
              </div>
            )}
        </>}
        {method === "manual" && <>
        <h3 className="pt-1 text-sm font-semibold" data-testid="macros">Macronutrientes</h3>
        {method === "manual" && manualMode === "g_kg" && <p className="text-xs text-slate-500">Em "Gramas por quilo" os macros seguem as gramas escolhidas ao lado.</p>}
        {MACRO_KEYS.map((k) => {
          const m = macros[k];
          const r = resolved?.macros[k];
          const locked = method === "manual" && manualMode === "g_kg";
          return (
            <div key={k} className="grid grid-cols-[110px_1fr_90px] items-center gap-2 text-sm" data-testid={`macro-${k}`}>
              <span className="font-medium">{NUTRIENTS[k].label}</span>
              <select className="input" disabled={locked} aria-label={`Modo de ${NUTRIENTS[k].label}`} value={m?.mode ?? ""} onChange={(e) => e.target.value ? setMacro(k, e.target.value as MacroMode, m?.value ?? 0) : setMacros(Object.fromEntries(Object.entries(macros).filter(([x]) => x !== k)))}>
                <option value="">sem meta</option>{MACRO_MODES.map((x) => <option key={x} value={x}>{MACRO_MODE_LABEL[x]}</option>)}
              </select>
              <NumberInput aria-label={`Valor de ${NUTRIENTS[k].label}`} disabled={!m || locked} value={m?.value ?? null} onValue={(v) => m && setMacro(k, m.mode, v ?? 0)} />
              {r && <div className="num col-span-2 col-start-2 -mt-1 text-xs text-slate-600" data-testid={`resolved-${k}`}>{fmt(r.gPerDay, 1)} g/dia · {fmt(r.gPerKg, 2)} g/kg · {fmt(r.kcal)} kcal · {fmt(r.pctOfTargetEnergy, 1)}% da meta</div>}
            </div>
          );
        })}
        {resolved && !(method === "manual" && manualMode === "g_kg") && (
          <div className="rounded-2xl bg-white/50 p-2 text-sm">
            Saldo de energia ainda disponível: <b className={resolved.unallocatedKcal < 0 ? "text-over" : ""}>{fmt(resolved.unallocatedKcal)} kcal</b>
            <div className="mt-1 flex flex-wrap gap-1">{MACRO_KEYS.map((k) => <button key={k} className="btn-ghost" onClick={() => setMacros(redistributeRemaining(input, k).macros)}>Distribuir saldo para {NUTRIENTS[k].label.toLowerCase()}</button>)}</div>
          </div>
        )}
        <p className="text-[11px] text-slate-500">Conversão 4 kcal/g (proteínas e carboidratos) e 9 kcal/g (lipídios). Editar um macro não altera os outros.</p>
        </>}
        {method === "formula" && <p className="text-[11px] text-slate-500">Os macronutrientes são definidos no cálculo manual.</p>}
        {saveRow}
      </div>
    </div>
  );
}

interface SavedTarget { id: string; createdAt: string; energy: EnergyCalculation; input: TargetInput }
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Linha do tempo das metas; "Nova meta" abre o cálculo (parte da meta anterior). */
export function Metas({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [list, setList] = useState<SavedTarget[] | null>(null);
  const [adding, setAddingRaw] = useState(!!newOn);
  const [editing, setEditing] = useState<string | null>(null);
  const setAdding = (v: boolean) => { setAddingRaw(v); if (v) setEditing(null); };
  const [msg, setMsg] = useState("");
  const { confirm, dialog } = useConfirm();
  const load = () => api<SavedTarget[]>(`/patients/${patient.id}/targets`).then((l) => { setList(l); if (!l.length) setAdding(true); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {dialog}
      {msg && <p className="mx-auto mb-2 max-w-4xl rounded-2xl bg-brand-50 p-2 text-sm text-brand-800">{msg}</p>}
      <Timeline title="Gasto energético" newLabel="Novo cálculo" adding={adding} setAdding={setAdding} testId="linha-metas"
        form={<MetaForm patient={patient} date={newOn ?? hojeSP()} onSaved={(m) => { setMsg(m); setAdding(false); load(); }} />}
        empty="Nenhuma meta registrada."
        items={list?.map((t) => {
          const r = resolveTargets(t.input);
          const e = t.energy;
          return {
            key: t.id, date: t.createdAt, title: `Meta: ${fmt(e.targetKcal)} kcal`,
            chips: <><span className="chip">{e.method === "manual" ? manualEnergyLabel(e).split(" (")[0].toLowerCase() : e.formulaId === AVERAGE_ID ? `média de ${e.average?.length ?? 0} fórmulas` : findFormula(e.formulaId ?? "")?.name ?? e.formulaId}{e.pregnancy && <span className="chip ml-1">gestante {e.pregnancy.trimester}º tri.</span>}</span>{Object.values(r.macros).map((m) => <span key={m.key} className="chip">{NUTRIENTS[m.key].label} {fmt(m.gPerKg, 1)} g/kg</span>)}</>,
            body: editing === t.id ? <MetaForm key={t.id} patient={patient} date={dayOf(t.createdAt)} edit={t} onCancel={() => setEditing(null)} onSaved={(m) => { setMsg(m); setEditing(null); load(); }} /> : <TargetView t={{ method: e.method, formula: e.method === "manual" || e.formulaId ? energyFormulaLabel(e) : null, bmrKcal: e.bmrKcal ?? null, teeKcal: e.teeKcal ?? null, activityFactor: e.activityFactor ?? null, adjustmentKcal: e.adjustmentKcal ?? null, targetKcal: e.targetKcal, macros: Object.values(r.macros).map((m) => ({ key: m.key, gPerDay: m.gPerDay, gPerKg: m.gPerKg })) }} />,
            actions: editing === t.id ? undefined : <><button className="btn" onClick={() => { setAddingRaw(false); setEditing(t.id); }}><Pencil size={14} /> Editar</button><button className="btn-danger" onClick={() => confirm({ title: "Apagar esta meta?", danger: true, confirmLabel: "Apagar", message: `A meta de ${new Date(t.createdAt).toLocaleDateString("pt-BR")} sai da linha do tempo e da consulta desse dia. Dietas já publicadas não mudam.`, onConfirm: async () => { await api(`/clinical/meta/${t.id}`, { method: "DELETE" }); setMsg(""); await load(); } })}><Trash2 size={14} /> Apagar</button></>,
          };
        }) ?? null}
      />
    </>
  );
}

function maskHeight(s: string): string { const d = s.replace(/\D/g, "").slice(0, 3); return d.length <= 1 ? d : `${d[0]},${d.slice(1)}`; }
