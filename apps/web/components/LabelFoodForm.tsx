"use client";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import type { FoodRow } from "./FoodPicker";

const FIELDS = [
  ["energy_kcal", "Energia (kcal)", true],
  ["protein_g", "Proteínas (g)", true],
  ["carbohydrate_g", "Carboidratos (g)", true],
  ["lipids_g", "Gorduras totais (g)", true],
  ["saturated_g", "Gorduras saturadas (g)", false],
  ["sugars_g", "Açúcares (g)", false],
  ["dietary_fiber_g", "Fibra alimentar (g)", false],
  ["sodium_mg", "Sódio (mg)", false],
] as const;

/** Cadastro pelo rótulo. Valores por porção do rótulo. Campo vazio = desconhecido; 0 = zero. */
export function LabelFoodForm({ onSaved, onCancel }: { onSaved: (f: FoodRow) => void; onCancel?: () => void }) {
  const [v, setV] = useState<Record<string, string>>({ name: "", brand: "", portionGrams: "", portionLabel: "", measureLabel: "", measureGrams: "", ingredients: "", allergens: "" });
  const [err, setErr] = useState("");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const num = (s?: string) => parseNum(s);
  async function save() {
    setErr("");
    try {
      const nutrients: Record<string, number | null> = {};
      for (const [k, , req] of FIELDS) {
        const n = num(v[k]);
        if (req && n === null) throw new Error("Preencha energia, proteínas, carboidratos e gorduras (use 0 se for zero)");
        nutrients[k] = n;
      }
      const f = await api<FoodRow>("/foods/label", {
        body: {
          name: v.name, brand: v.brand, portionGrams: num(v.portionGrams), portionLabel: v.portionLabel || undefined, nutrients,
          householdMeasures: v.measureLabel && num(v.measureGrams) ? [{ label: v.measureLabel, grams: num(v.measureGrams) }] : [],
          ingredients: v.ingredients.split(",").map((s) => s.trim()).filter(Boolean),
          allergens: v.allergens.split(",").map((s) => s.trim()).filter(Boolean),
        },
      });
      onSaved(f);
    } catch (e) { setErr((e as Error).message); }
  }
  const TEXT = ["name", "brand", "portionLabel", "measureLabel", "ingredients", "allergens"];
  const inp = (k: string, label: string, ph = "") => (
    <div><label className="label" htmlFor={`lb-${k}`}>{label}</label><input id={`lb-${k}`} className="input" inputMode={TEXT.includes(k) ? undefined : "decimal"} value={v[k] ?? ""} onChange={set(k)} placeholder={ph} /></div>
  );
  return (
    <div className="space-y-2" data-testid="label-form">
      <div className="text-sm font-semibold">Cadastrar pelo rótulo</div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {inp("name", "Produto", "Ex.: Whey concentrado baunilha")}
        {inp("brand", "Marca")}
        {inp("portionGrams", "Porção do rótulo (g ou ml)", "30")}
        {inp("portionLabel", "Porção em medida caseira", "1 scoop")}
        {FIELDS.map(([k, l]) => <div key={k}>{inp(k, l)}</div>)}
        {inp("measureLabel", "Outra medida caseira", "colher de sopa")}
        {inp("measureGrams", "…equivale a (g)", "15")}
      </div>
      {inp("ingredients", "Ingredientes (separados por vírgula)", "proteína do soro do leite, cacau, lecitina de soja")}
      {inp("allergens", "Alérgicos: contém (separados por vírgula)", "leite, soja")}
      <p className="text-[11px] text-slate-500">Valores por porção do rótulo. Campo vazio = desconhecido; 0 = zero.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2"><button type="button" className="btn-primary" onClick={save}>Salvar e usar</button>{onCancel && <button type="button" className="btn" onClick={onCancel}>Cancelar</button>}</div>
    </div>
  );
}
