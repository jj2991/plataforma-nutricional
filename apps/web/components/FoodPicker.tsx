"use client";
import { useEffect, useRef, useState } from "react";
import { FOOD_SOURCES, fmt, matchesQuery, recipeToFood, type RecipeDef, type HouseholdMeasure, type MealItem, type NutrientProfile, type Unit } from "@porcao/core";
import { api } from "@/lib/api-client";
import { LabelFoodForm } from "./LabelFoodForm";

export interface FoodRow {
  id: string; name: string; brand: string | null; sourceCode: string; sourceRef: string | null; preparation: string | null;
  groupName: string | null; basisGrams: number; gramsPerMl: number | null; nutrients: NutrientProfile; measures: HouseholdMeasure[];
}

const per100 = (f: FoodRow, k: keyof NutrientProfile) => {
  const v = f.nutrients[k];
  if (v === null || v === undefined) return null;
  if (typeof v === "object") return 0;
  return (v * 100) / f.basisGrams;
};

/** Busca de alimentos (TACO primeiro) + quantidade + "Cadastrar pelo rótulo". Devolve o MealItem pronto (snapshot). */
export function FoodPicker({ onPick, submitLabel = "Adicionar" }: { onPick: (item: MealItem) => void | Promise<void>; submitLabel?: string }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<FoodRow[]>([]);
  const [sel, setSel] = useState<FoodRow | null>(null);
  const [qty, setQty] = useState("100");
  const [unit, setUnit] = useState<Unit>("g");
  const [measure, setMeasure] = useState<string>("");
  const [showLabel, setShowLabel] = useState(false);
  const [err, setErr] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setRows([]); return; }
    timer.current = setTimeout(async () => {
      const [foods, recipes] = await Promise.all([
        api<FoodRow[]>(`/foods?q=${encodeURIComponent(q)}`).catch(() => []),
        api<{ id: string; name: string; definition: RecipeDef }[]>("/recipes").catch(() => []),
      ]);
      const rec = recipes.filter((r) => matchesQuery(r.name, q)).map((r): FoodRow => {
        const f = recipeToFood(r.definition);
        return { id: `recipe:${r.id}`, name: r.name, brand: null, sourceCode: "RECEITA", sourceRef: null, preparation: f.preparation ?? null, groupName: "Receita", basisGrams: 100, gramsPerMl: null, nutrients: f.nutrients, measures: f.measures ?? [] };
      });
      setRows([...rec, ...foods]);
    }, 200);
  }, [q]);

  function choose(f: FoodRow) {
    setSel(f); setErr("");
    if (f.sourceCode === "ROTULO" && f.measures[0]) { setUnit("porcao"); setQty("1"); setMeasure(f.measures[0].label); }
    else { setUnit("g"); setQty("100"); setMeasure(f.measures[0]?.label ?? ""); }
  }

  async function add() {
    if (!sel) return;
    setErr("");
    try {
      const [item] = await api<MealItem[]>("/library/items", { body: { items: [{ foodId: sel.id, quantity: Number(String(qty).replace(",", ".")), unit, measureLabel: unit === "g" || unit === "ml" ? null : measure }] } });
      await onPick(item);
      setSel(null); setQ(""); setRows([]);
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div className="space-y-2" data-testid="food-picker">
      <div className="flex gap-2">
        <input className="input" placeholder="Buscar alimento (ex.: arroz cozido, whey, aipim)" value={q} onChange={(e) => { setQ(e.target.value); setSel(null); }} aria-label="Buscar alimento" />
        <button type="button" className="btn whitespace-nowrap" onClick={() => setShowLabel((s) => !s)}>Cadastrar pelo rótulo</button>
      </div>
      {showLabel && (
        <div className="rounded-md border border-brand-200 bg-brand-50 p-3">
          <LabelFoodForm onSaved={(f) => { setShowLabel(false); choose(f); setQ(f.name); setRows([f]); }} onCancel={() => setShowLabel(false)} />
        </div>
      )}
      {!sel && rows.length > 0 && (
        <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200 bg-white">
          {rows.map((f) => (
            <li key={f.id}>
              <button type="button" className="w-full px-3 py-2 text-left hover:bg-brand-50" onClick={() => choose(f)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{f.name}{f.brand ? ` — ${f.brand}` : ""}</span>
                  <span className="chip shrink-0">{FOOD_SOURCES[f.sourceCode as keyof typeof FOOD_SOURCES]?.label ?? f.sourceCode}</span>
                </div>
                <div className="num text-xs text-slate-500">
                  {f.groupName}{f.preparation ? ` · ${f.preparation}` : ""} · por 100 g: {fmt(per100(f, "energy_kcal"))} kcal · P {fmt(per100(f, "protein_g"), 1)} · C {fmt(per100(f, "carbohydrate_g"), 1)} · L {fmt(per100(f, "lipids_g"), 1)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sel && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-slate-200 bg-white p-2">
          <div className="min-w-0 flex-1 text-sm font-medium">{sel.name}{sel.brand ? ` — ${sel.brand}` : ""}</div>
          <div className="w-24"><label className="label" htmlFor="fp-qty">Qtd.</label><input id="fp-qty" className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
          <div className="w-40">
            <label className="label" htmlFor="fp-unit">Unidade</label>
            <select id="fp-unit" className="input" value={unit === "g" || unit === "ml" ? unit : `m:${measure}`} onChange={(e) => {
              const v = e.target.value;
              if (v === "g" || v === "ml") setUnit(v); else { setUnit(sel.sourceCode === "ROTULO" ? "porcao" : "medida"); setMeasure(v.slice(2)); }
            }}>
              <option value="g">gramas</option>
              {sel.gramsPerMl ? <option value="ml">mililitros</option> : null}
              {sel.measures.map((m) => <option key={m.label} value={`m:${m.label}`}>{m.label} ({fmt(m.grams)} g)</option>)}
            </select>
          </div>
          <button type="button" className="btn-primary" onClick={add}>{submitLabel}</button>
          <button type="button" className="btn-ghost" onClick={() => setSel(null)}>Cancelar</button>
        </div>
      )}
      {err && <p className="text-sm text-red-700">{err}</p>}
    </div>
  );
}
