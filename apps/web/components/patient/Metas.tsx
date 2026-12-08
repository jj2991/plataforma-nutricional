"use client";
import { useEffect, useMemo, useState } from "react";
import { MACRO_KEYS, MACRO_MODE_LABEL, MACRO_MODES, NUTRIENTS, fmt, redistributeRemaining, resolveTargets, type MacroKey, type MacroMode, type TargetInput, type FormulaDef } from "@porcao/core";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

export function Metas({ patient }: { patient: PatientInfo }) {
  const [formulas, setFormulas] = useState<Omit<FormulaDef, "compute">[]>([]);
  const [method, setMethod] = useState<"manual" | "formula">("manual");
  const [kcal, setKcal] = useState("2000");
  const [fid, setFid] = useState("mifflin_st_jeor");
  const [af, setAf] = useState("1.55"); const [adj, setAdj] = useState("0"); const [ffm, setFfm] = useState("");
  const [weight, setWeight] = useState<{ kg: string; date: string | null; note: string }>({ kg: "", date: null, note: "peso atual" });
  const [height, setHeight] = useState<number | null>(null);
  const [macros, setMacros] = useState<TargetInput["macros"]>({ protein_g: { mode: "g_per_kg", value: 2 } });
  const [saved, setSaved] = useState<{ createdAt: string; energy: { method: string; bmrKcal?: number; teeKcal?: number; targetKcal: number; formulaId?: string } } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    api("/formulas").then(setFormulas);
    api(`/patients/${patient.id}/assessments`).then((l) => { const a = [...l].reverse().find((x: { weightKg: number | null }) => x.weightKg); if (a) { setWeight((w) => ({ ...w, kg: String(a.weightKg), date: a.date })); setHeight(a.heightCm); } });
    api(`/patients/${patient.id}/target`).then((t) => { if (t) { setSaved(t); setMacros(t.input.macros); setMethod(t.energy.method); setKcal(String(Math.round(t.input.energyKcal))); } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const f = formulas.find((x) => x.id === fid);
  const wKg = Number(weight.kg.replace(",", "."));
  const energy = useMemo(() => {
    if (method === "manual") return Number(kcal.replace(",", "."));
    return null;
  }, [method, kcal]);
  const input: TargetInput = { energyKcal: energy ?? 0, referenceWeightKg: wKg || 0, referenceWeightDate: weight.date, referenceWeightNote: weight.note, macros };
  const resolved = input.energyKcal > 0 && input.referenceWeightKg > 0 ? resolveTargets(input) : null;

  async function save() {
    setMsg("");
    try {
      const body = method === "manual"
        ? { method, energyKcal: energy, input }
        : { method, formulaId: fid, activityFactor: af, adjustmentKcal: adj, params: { sex: patient.sex, ageYears: patient.age, weightKg: wKg, heightCm: height, fatFreeMassKg: ffm ? Number(ffm) : null }, input };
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
          <div className="space-y-2">
            <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">Fórmulas favoritas por público ainda serão definidas pelo nutricionista. Catálogo atual abaixo, com fonte e público.</p>
            <select className="input" value={fid} onChange={(e) => setFid(e.target.value)} aria-label="Fórmula">{formulas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            {f && <p className="text-[11px] text-slate-500">{f.source} · Público: {f.population} · {f.units}</p>}
            <div className="grid grid-cols-3 gap-2">
              <div><label className="label" htmlFor="mt-af">Fator atividade</label><input id="mt-af" className="input" value={af} onChange={(e) => setAf(e.target.value)} /></div>
              <div><label className="label" htmlFor="mt-adj">Ajuste (kcal)</label><input id="mt-adj" className="input" value={adj} onChange={(e) => setAdj(e.target.value)} /></div>
              {f?.params.includes("fatFreeMassKg") && <div><label className="label" htmlFor="mt-ffm">Massa magra (kg)</label><input id="mt-ffm" className="input" value={ffm} onChange={(e) => setFfm(e.target.value)} /></div>}
            </div>
            <p className="text-[11px] text-slate-500">Dados usados: {patient.sex === "F" ? "feminino" : "masculino"}, {patient.age} anos, {weight.kg || "?"} kg, {height ?? "?"} cm.</p>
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
