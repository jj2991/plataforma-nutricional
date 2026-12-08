"use client";
import { useState } from "react";
import { computeItems, type MealItem } from "@porcao/core";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import { ItemsEditor } from "./library";
import { MacroLine } from "./Nutrition";

/** Receita: ingredientes + rendimento (peso pronto) + porção. Vira um "alimento" usável nas refeições. */
export function RecipeForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(""); const [items, setItems] = useState<MealItem[]>([]);
  const [yieldG, setYield] = useState(""); const [portion, setPortion] = useState(""); const [portionLabel, setPL] = useState("porção"); const [instructions, setInstr] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="space-y-2">
      <div className="grid gap-2 md:grid-cols-4">
        <div className="md:col-span-2"><label className="label" htmlFor="rc-n">Nome da receita</label><input id="rc-n" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="label" htmlFor="rc-y">Rendimento pronto (g)</label><input id="rc-y" className="input" inputMode="decimal" value={yieldG} onChange={(e) => setYield(e.target.value)} /></div>
        <div><label className="label" htmlFor="rc-p">Porção (g)</label><input id="rc-p" className="input" inputMode="decimal" value={portion} onChange={(e) => setPortion(e.target.value)} /></div>
        <div><label className="label" htmlFor="rc-pl">Nome da porção</label><input id="rc-pl" className="input" value={portionLabel} onChange={(e) => setPL(e.target.value)} /></div>
      </div>
      <div className="text-xs font-semibold uppercase text-slate-500">Ingredientes</div>
      <ItemsEditor items={items} onChange={setItems} />
      <MacroLine t={computeItems(items)} />
      <textarea className="input" rows={2} placeholder="Modo de preparo" value={instructions} onChange={(e) => setInstr(e.target.value)} />
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" onClick={async () => {
          try {
            await api("/recipes", { body: { name, yieldGrams: parseNum(yieldG), portionGrams: parseNum(portion), portionLabel, instructions, ingredients: items.map((i) => ({ foodId: i.food.foodId, quantity: i.quantity, unit: i.unit, measureLabel: i.measure?.label, measureGrams: i.measure?.grams })) } });
            onSaved();
          } catch (e) { setErr((e as Error).message); }
        }}>Salvar receita</button>
        <button className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
