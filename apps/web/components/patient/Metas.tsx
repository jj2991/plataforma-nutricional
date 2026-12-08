"use client";
import { useEffect, useMemo, useState } from "react";
import { ACTIVITY_LEVELS, FORMULAS, INJURY_FACTORS, MACRO_KEYS, MACRO_MODE_LABEL, MACRO_MODES, NUTRIENTS, PHYSICAL_ACTIVITIES, calculateEnergy, fmt, redistributeRemaining, resolveTargets, type ActivityEntry, type ActivityLevelId, type MacroKey, type MacroMode, type TargetInput } from "@porcao/core";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

export function Metas({ patient }: { patient: PatientInfo }) {
  const formulas = FORMULAS.filter((x) => !x.hidden);
  const [level, setLevel] = useState<ActivityLevelId>("moderada");
  const [useInjury, setUseInjury] = useState(false); const [injury, setInjury] = useState("1.2");
  const [acts, setActs] = useState<(ActivityEntry & { key: number })[]>([]);
  const [method, setMethod] = useState<"manual" | "formula">("manual");
  const [kcal, setKcal] = useState("2000");
  const [fid, setFid] = useState("harris_benedict_1919");
  const [adj, setAdj] = useState("0"); const [ffm, setFfm] = useState("");
  const [weight, setWeight] = useState<{ kg: string; date: string | null; note: string }>({ kg: "", date: null, note: "peso atual" });
  const [height, setHeight] = useState<number | null>(null);
  const [macros, setMacros] = useState<TargetInput["macros"]>({ protein_g: { mode: "g_per_kg", value: 2 } });
  const [saved, setSaved] = useState<{ createdAt: string; energy: { method: string; bmrKcal?: number; teeKcal?: number; targetKcal: number; formulaId?: string } } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    api(`/patients/${patient.id}/assessments`).then((l) => { const a = [...l].reverse().find((x: { weightKg: number | null }) => x.weightKg); if (a) { setWeight((w) => ({ ...w, kg: String(a.weightKg), date: a.date })); setHeight(a.heightCm); } });
    api(`/patients/${patient.id}/target`).then((t) => { if (t) { setSaved(t); setMacros(t.input.macros); setMethod(t.energy.method); setKcal(String(Math.round(t.input.energyKcal))); } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const f = formulas.find((x) => x.id === fid);
  const wKg = Number(weight.kg.replace(",", "."));
  const params = { sex: patient.sex, ageYears: patient.age, weightKg: wKg, heightCm: height ?? NaN, fatFreeMassKg: ffm ? Number(ffm.replace(",", ".")) : null };
  const energyOpts = { activityLevel: level, injuryFactor: useInjury ? Number(injury) : 1, activities: acts.map(({ key, ...a }) => a), adjustmentKcal: Number(adj.replace(",", ".")) || 0 };
  const calc = useMemo(() => {
    if (method !== "formula") return null;
    try { return { ok: true as const, r: calculateEnergy(fid, params, energyOpts) }; } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  }, [method, fid, JSON.stringify(params), JSON.stringify(energyOpts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const energy = method === "manual" ? Number(kcal.replace(",", ".")) : calc?.ok ? calc.r.targetKcal : null;
  const input: TargetInput = { energyKcal: energy ?? 0, referenceWeightKg: wKg || 0, referenceWeightDate: weight.date, referenceWeightNote: weight.note, macros };
  const resolved = input.energyKcal > 0 && input.referenceWeightKg > 0 ? resolveTargets(input) : null;

  async function save() {
    setMsg("");
    try {
      const body = method === "manual"
        ? { method, energyKcal: energy, input }
        : { method, formulaId: fid, ...energyOpts, params, input };
      const t = await api(`/patients/${patient.id}/target`, { body });
      setSaved(t); setKcal(String(Math.round(t.input.energyKcal))); setMethod("manual" === t.energy.method ? "manual" : "formula");
      setMsg(`Meta salva: ${fmt(t.input.energyKcal)} kcal`);
    } catch (e) { setMsg((e as Error).message); }
  }
  const setMacro = (k: MacroKey, mode: MacroMode, value: number) => setMacros({ ...macros, [k]: { mode, value } });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-3 p-4" data-testid="metas">
        <h3 className="text-sm font-semibold">Energia</h3>
        <div className="flex gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="radio" checked={method === "manual"} onChange={() => setMethod("manual")} /> Meta manual</label>
          <label className="flex items-center gap-1"><input type="radio" checked={method === "formula"} onChange={() => setMethod("formula")} /> Calcular por fórmula</label>
        </div>
        {method === "manual" ? (
          <div><label className="label" htmlFor="mt-kcal">Meta calórica prescrita (kcal/dia)</label><input id="mt-kcal" className="input" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} /></div>
        ) : (
          <div className="space-y-3">
            <div><label className="label" htmlFor="mt-f">Protocolo</label>
              <select id="mt-f" className="input" value={fid} onChange={(e) => setFid(e.target.value)} aria-label="Fórmula">{formulas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            {f && <p className="text-[11px] text-slate-500">{f.source} · Público: {f.population} · {f.units}</p>}
            <fieldset>
              <legend className="label">Nível de atividade</legend>
              <div className="space-y-1">
                {ACTIVITY_LEVELS.map((a) => (
                  <label key={a.id} className={`flex cursor-pointer gap-2 rounded-xl p-2 text-sm transition ${level === a.id ? "bg-brand-50 ring-1 ring-brand-500/40" : "hover:bg-white/60"}`}>
                    <input type="radio" name="nivel" className="mt-1" checked={level === a.id} onChange={() => setLevel(a.id)} />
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
                  <input className="input" aria-label="Minutos por sessão" title="min/sessão" value={a.minutesPerSession} onChange={(e) => setActs(acts.map((y, j) => (j === i ? { ...y, minutesPerSession: Number(e.target.value) || 0 } : y)))} />
                  <input className="input" aria-label="Vezes por semana" title="vezes/semana" value={a.sessionsPerWeek} onChange={(e) => setActs(acts.map((y, j) => (j === i ? { ...y, sessionsPerWeek: Number(e.target.value) || 0 } : y)))} />
                  <button className="btn-ghost text-red-600" onClick={() => setActs(acts.filter((_, j) => j !== i))}>Remover</button>
                </div>
              ))}
              <button className="btn-ghost" onClick={() => setActs([...acts, { key: Date.now(), activityId: PHYSICAL_ACTIVITIES[0].id, label: PHYSICAL_ACTIVITIES[0].label, met: PHYSICAL_ACTIVITIES[0].met, minutesPerSession: 60, sessionsPerWeek: 3 }])}>+ Atividade física</button>
              {acts.length > 0 && <p className="ml-1 text-[11px] text-slate-500">(MET − 1) × peso × horas por semana ÷ 7 — só o gasto acima do repouso. Ao somar atividades, prefira o nível Sedentário para não contar duas vezes.</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useInjury} onChange={(e) => setUseInjury(e.target.checked)} /> Incluir fator de injúria</label>
                {useInjury && <select className="input mt-1" aria-label="Fator de injúria" value={injury} onChange={(e) => setInjury(e.target.value)}>{INJURY_FACTORS.filter((x) => x.factor > 1).map((x) => <option key={x.id} value={x.factor}>{x.label} ({fmt(x.factor, 1)})</option>)}</select>}
              </div>
              <div><label className="label" htmlFor="mt-adj">Ajuste (kcal)</label><input id="mt-adj" className="input" value={adj} onChange={(e) => setAdj(e.target.value)} /></div>
              {f?.params.includes("fatFreeMassKg") && <div><label className="label" htmlFor="mt-ffm">Massa livre de gordura (kg)</label><input id="mt-ffm" className="input" value={ffm} onChange={(e) => setFfm(e.target.value)} /></div>}
            </div>
            <p className="text-[11px] text-slate-500">Dados usados: {patient.sex === "F" ? "feminino" : "masculino"}, {patient.age} anos, {weight.kg || "?"} kg, {height ?? "?"} cm.</p>
            <div className="rounded-2xl bg-white/60 p-3" data-testid="resultado-energia">
              <div className="label">Resultado</div>
              {calc?.ok ? (
                <div className="grid grid-cols-3 gap-2">
                  <div><div className="text-[11px] font-semibold text-slate-500">TMB · Taxa metabólica basal</div><div className="num text-2xl font-bold">{calc.r.bmrKcal === null ? "—" : `${fmt(calc.r.bmrKcal)} kcal`}</div></div>
                  <div><div className="text-[11px] font-semibold text-slate-500">GET · Gasto energético total</div><div className="num text-2xl font-bold" data-testid="get">{fmt(calc.r.teeKcal)} kcal</div></div>
                  <div><div className="text-[11px] font-semibold text-slate-500">Meta (GET + ajuste)</div><div className="num text-2xl font-bold text-brand-700">{fmt(calc.r.targetKcal)} kcal</div></div>
                  {!!calc.r.activitiesKcal && <div className="col-span-3 text-xs text-slate-500">Inclui {fmt(calc.r.activitiesKcal)} kcal/dia de atividades físicas.</div>}
                  {calc.r.warnings?.map((w) => <div key={w} className="col-span-3 text-xs text-warn">{w}</div>)}
                </div>
              ) : <p className="text-sm text-warn">{calc?.error}</p>}
            </div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <div><label className="label" htmlFor="mt-w">Peso de referência (kg)</label><input id="mt-w" className="input" value={weight.kg} onChange={(e) => setWeight({ ...weight, kg: e.target.value, date: null })} /></div>
          <div className="col-span-2"><label className="label" htmlFor="mt-wn">Qual peso</label><input id="mt-wn" className="input" value={weight.note} onChange={(e) => setWeight({ ...weight, note: e.target.value })} /></div>
        </div>
        <p className="text-[11px] text-slate-500">{weight.date ? `Peso da avaliação de ${new Date(weight.date + "T12:00").toLocaleDateString("pt-BR")}.` : "Peso informado manualmente."}</p>
        {saved && <div className="rounded-2xl bg-white/50 p-2 text-xs">Última meta salva em {new Date(saved.createdAt).toLocaleString("pt-BR")}: {saved.energy.method === "formula" ? `TMB ${fmt(saved.energy.bmrKcal)} kcal → GET ${fmt(saved.energy.teeKcal)} kcal → ` : ""}meta final <b>{fmt(saved.energy.targetKcal)} kcal</b></div>}
      </div>
      <div className="card space-y-3 p-4">
        <h3 className="text-sm font-semibold">Macronutrientes</h3>
        {MACRO_KEYS.map((k) => {
          const m = macros[k];
          const r = resolved?.macros[k];
          return (
            <div key={k} className="grid grid-cols-[110px_1fr_90px] items-center gap-2 text-sm" data-testid={`macro-${k}`}>
              <span className="font-medium">{NUTRIENTS[k].label}</span>
              <select className="input" aria-label={`Modo de ${NUTRIENTS[k].label}`} value={m?.mode ?? ""} onChange={(e) => e.target.value ? setMacro(k, e.target.value as MacroMode, m?.value ?? 0) : setMacros(Object.fromEntries(Object.entries(macros).filter(([x]) => x !== k)))}>
                <option value="">sem meta</option>{MACRO_MODES.map((x) => <option key={x} value={x}>{MACRO_MODE_LABEL[x]}</option>)}
              </select>
              <input className="input" aria-label={`Valor de ${NUTRIENTS[k].label}`} inputMode="decimal" disabled={!m} value={m?.value ?? ""} onChange={(e) => m && setMacro(k, m.mode, Number(e.target.value.replace(",", ".")) || 0)} />
              {r && <div className="num col-span-3 -mt-1 pl-[118px] text-xs text-slate-600" data-testid={`resolved-${k}`}>{fmt(r.gPerDay, 1)} g/dia · {fmt(r.gPerKg, 2)} g/kg · {fmt(r.kcal)} kcal · {fmt(r.pctOfTargetEnergy, 1)}% da meta</div>}
            </div>
          );
        })}
        {resolved && (
          <div className="rounded-2xl bg-white/50 p-2 text-sm">
            Saldo de energia ainda disponível: <b className={resolved.unallocatedKcal < 0 ? "text-over" : ""}>{fmt(resolved.unallocatedKcal)} kcal</b>
            <div className="mt-1 flex flex-wrap gap-1">{MACRO_KEYS.map((k) => <button key={k} className="btn-ghost" onClick={() => setMacros(redistributeRemaining(input, k).macros)}>Distribuir saldo para {NUTRIENTS[k].label.toLowerCase()}</button>)}</div>
          </div>
        )}
        <p className="text-[11px] text-slate-500">Conversão 4 kcal/g (proteínas e carboidratos) e 9 kcal/g (lipídios). Editar um macro não altera os outros.</p>
        <button className="btn-primary" onClick={save}>Salvar meta</button> {msg && <span className="text-sm">{msg}</span>}
      </div>
    </div>
  );
}
