"use client";
/** Alimentos › Receitas: receitas com rendimento e porção, usadas como alimento nas refeições. */
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { fmt, recipeToFood, type RecipeDef } from "@porcao/core";
import { api } from "@/lib/api-client";
import { RecipeForm } from "@/components/RecipeForm";

type Recipe = { id: string; name: string; definition: RecipeDef };

export function RecipesTab() {
  const [list, setList] = useState<Recipe[]>([]);
  const [open, setOpen] = useState(false);
  const load = () => api<Recipe[]>("/recipes").then(setList);
  useEffect(() => { load(); }, []);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-500">A receita vira um alimento: busque pelo nome ao adicionar alimento numa refeição.</p>
        <button className="btn-primary" onClick={() => setOpen((o) => !o)}><Plus size={16} />Nova receita</button>
      </div>
      {open && <div className="card p-4"><h2 className="mb-2 font-semibold">Nova receita</h2><RecipeForm onSaved={() => { setOpen(false); load(); }} onCancel={() => setOpen(false)} /></div>}
      <div className="card divide-y divide-navy-900/[0.06] p-0">
        {list.map((r) => {
          const f = recipeToFood(r.definition);
          const k = f.nutrients.energy_kcal;
          return (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm" data-testid="receita">
              <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">rende {fmt(r.definition.yieldGrams)} g · porção {fmt(r.definition.portionGrams)} g · {r.definition.ingredients.length} ingredientes</div></div>
              <div className="num text-xs text-slate-600">{typeof k === "number" ? `${fmt((k * 100) / f.basisGrams)} kcal / 100 g` : ""}</div>
            </div>
          );
        })}
        {!list.length && <p className="px-4 py-3 text-sm text-slate-500">Nenhuma receita ainda.</p>}
      </div>
    </div>
  );
}
