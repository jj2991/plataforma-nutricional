"use client";
import { useState } from "react";
import { computeItems, type MealItem, type RecipeDef } from "@porcao/core";
import { api } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";
import { ItemsEditor } from "./library";
import { MacroLine } from "./Nutrition";

/** Receita: ingredientes + rendimento (peso pronto) + porção. Vira um "alimento" usável nas refeições. */
export function RecipeForm({ initial, onSaved, onCancel }: { initial?: { id: string; definition: RecipeDef }; onSaved: () => void; onCancel: () => void }) {
  const d = initial?.definition;
  const [name, setName] = useState(d?.name ?? ""); const [items, setItems] = useState<MealItem[]>(d?.ingredients ?? []);
  const [yieldG, setYield] = useState(numToInput(d?.yieldGrams)); const [portion, setPortion] = useState(numToInput(d?.portionGrams)); const [portionLabel, setPL] = useState(d?.portionLabel ?? "porção"); const [instructions, setInstr] = useState(d?.instructions ?? "");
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
            const body = { name, yieldGrams: parseNum(yieldG), portionGrams: parseNum(portion), portionLabel, instructions, ingredients: items };
            if (initial) await api(`/recipes/${initial.id}`, { method: "PUT", body });
            else await api("/recipes", { body });
            onSaved();
          } catch (e) { setErr((e as Error).message); }
        }}>Salvar receita</button>
        <button className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
