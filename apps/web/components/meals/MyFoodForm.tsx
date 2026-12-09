"use client";
/**
 * Meus alimentos: cadastro próprio (ex.: pelo rótulo) com descrição, porção, calorias,
 * macronutrientes, micronutrientes (vitaminas, minerais, açúcares, fibra e gorduras) e medidas caseiras.
 * Valores POR PORÇÃO. Campo vazio = desconhecido; 0 = zero.
 */
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { NUTRIENT_GROUPS, NUTRIENTS, type NutrientKey } from "@porcao/core";
import { api } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";
import type { FoodRow } from "@/components/FoodPicker";
import { Sheet } from "./Sheet";

const MACROS: NutrientKey[] = ["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g"];
const MICRO_GROUPS = (["outros", "gorduras", "minerais", "vitaminas"] as const).map((g) => ({
  id: g, label: NUTRIENT_GROUPS[g], keys: (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => NUTRIENTS[k].group === g),
}));
const LABEL: Partial<Record<NutrientKey, string>> = { energy_kcal: "Calorias", protein_g: "Proteína", carbohydrate_g: "Carboidrato", lipids_g: "Lipídio" };

type Measure = { label: string; grams: string };

function fromFood(f?: FoodRow) {
  const n: Record<string, string> = {};
  if (f) for (const [k, v] of Object.entries(f.nutrients)) n[k] = typeof v === "number" ? numToInput(Math.round(v * 1000) / 1000) : "";
  const [portion, ...rest] = f?.measures ?? [];
  return {
    name: f?.name ?? "", brand: f?.brand ?? "",
    portionGrams: f ? numToInput(f.basisGrams) : "100", portionLabel: portion?.label ?? "100 gramas",
    n,
    measures: rest.map((m) => ({ label: m.label, grams: numToInput(m.grams) })) as Measure[],
    allergens: (f as FoodRow & { allergens?: string[] | null })?.allergens?.join(", ") ?? "",
  };
}

export function MyFoodForm({ food, onSaved, onClose, level = 1 }: { food?: FoodRow; onSaved: (f: FoodRow) => void; onClose: () => void; level?: number }) {
  const [v, setV] = useState(() => fromFood(food));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const setN = (k: string, x: string) => setV((s) => ({ ...s, n: { ...s.n, [k]: x } }));
  const filled = (keys: NutrientKey[]) => keys.filter((k) => (v.n[k] ?? "") !== "").length;

  async function save() {
    setErr("");
    const nutrients: Record<string, number | null> = {};
    for (const k of Object.keys(NUTRIENTS)) nutrients[k] = parseNum(v.n[k]);
    if (MACROS.some((k) => nutrients[k] === null)) return setErr("Preencha calorias, proteína, carboidrato e lipídio (use 0 se for zero).");
    const portionGrams = parseNum(v.portionGrams);
    if (!portionGrams || portionGrams <= 0) return setErr("Informe a porção em gramas.");
    const body = {
      name: v.name, brand: v.brand, portionGrams, portionLabel: v.portionLabel.trim() || `${v.portionGrams} gramas`, nutrients,
      householdMeasures: v.measures.map((m) => ({ label: m.label, grams: parseNum(m.grams) ?? 0 })).filter((m) => m.label.trim() && m.grams > 0),
      allergens: v.allergens.split(",").map((s) => s.trim()).filter(Boolean),
    };
    setBusy(true);
    try {
      const f = food ? await api<FoodRow>(`/foods/mine/${food.id}`, { method: "PUT", body }) : await api<FoodRow>("/foods/label", { body });
      onSaved(f);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  const numIn = (k: string, label: string, unit: string, req = false) => (
    <div key={k}>
      <label className="label" htmlFor={`mf-${k}`}>{label}{req ? " *" : ""} <span className="normal-case text-slate-400">({unit})</span></label>
      <input id={`mf-${k}`} className="input" inputMode="decimal" value={v.n[k] ?? ""} onChange={(e) => setN(k, e.target.value)} />
    </div>
  );

  return (
    <Sheet wide level={level} title={food ? "Editar alimento" : "Novo alimento"} onClose={onClose} testId="meu-alimento" footer={<>
      {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar alimento"}</button>
    </>}>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div><label className="label" htmlFor="mf-nome">Descrição *</label><input id="mf-nome" className="input" autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Ex.: Whey concentrado baunilha" /></div>
        <div><label className="label" htmlFor="mf-marca">Marca (opcional)</label><input id="mf-marca" className="input" value={v.brand} onChange={(e) => setV({ ...v, brand: e.target.value })} /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="mf-porcao">Porção (g) *</label><input id="mf-porcao" className="input" inputMode="decimal" value={v.portionGrams} onChange={(e) => setV({ ...v, portionGrams: e.target.value })} placeholder="100" /></div>
        <div><label className="label" htmlFor="mf-porcao-nome">Nome da porção</label><input id="mf-porcao-nome" className="input" value={v.portionLabel} onChange={(e) => setV({ ...v, portionLabel: e.target.value })} placeholder="Ex.: 100 gramas, 1 scoop, 2 fatias" /></div>
      </div>
      <p className="-mt-1 text-[11px] text-slate-500">Todos os valores abaixo são <b>por porção</b>. Campo vazio = não informado; 0 = zero.</p>

      <section className="rounded-2xl bg-white/70 p-3">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Calorias e macronutrientes</h3>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{MACROS.map((k) => numIn(k, LABEL[k] ?? NUTRIENTS[k].label, NUTRIENTS[k].unit, true))}</div>
      </section>

      {MICRO_GROUPS.map((g) => (
        <details key={g.id} className="rounded-2xl bg-white/70 p-3" open={g.id === "outros" || filled(g.keys) > 0}>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-500">{g.label}{filled(g.keys) ? <span className="ml-1 normal-case text-brand-700">· {filled(g.keys)} preenchidos</span> : null}</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">{g.keys.map((k) => numIn(k, NUTRIENTS[k].label, NUTRIENTS[k].unit))}</div>
        </details>
      ))}

      <section className="rounded-2xl bg-white/70 p-3">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Medidas caseiras</h3>
        <div className="space-y-2">
          {v.measures.map((m, i) => (
            <div key={i} className="grid grid-cols-[1fr_120px_auto] items-end gap-2">
              <div><label className="label" htmlFor={`mf-m-${i}`}>Medida</label><input id={`mf-m-${i}`} className="input" value={m.label} onChange={(e) => setV({ ...v, measures: v.measures.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} placeholder="Ex.: colher de sopa" /></div>
              <div><label className="label" htmlFor={`mf-mg-${i}`}>Gramas</label><input id={`mf-mg-${i}`} className="input" inputMode="decimal" value={m.grams} onChange={(e) => setV({ ...v, measures: v.measures.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)) })} placeholder="15" /></div>
              <button type="button" className="mb-1 rounded-full p-2 text-red-600 hover:bg-red-50" aria-label="Remover medida" onClick={() => setV({ ...v, measures: v.measures.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
            </div>
          ))}
          <button type="button" className="btn-ghost" onClick={() => setV({ ...v, measures: [...v.measures, { label: "", grams: "" }] })}><Plus size={14} />Adicionar medida caseira</button>
          <p className="text-[11px] text-slate-500">A porção acima já entra como medida. Aqui vão as outras (colher, unidade, fatia…).</p>
        </div>
      </section>

      <div><label className="label" htmlFor="mf-alerg">Contém alérgicos (opcional, separe por vírgula)</label><input id="mf-alerg" className="input" value={v.allergens} onChange={(e) => setV({ ...v, allergens: e.target.value })} placeholder="leite, soja" /></div>
    </Sheet>
  );
}
