"use client";
/** Alimentos › Receitas: receitas com rendimento e porção, usadas como alimento nas refeições. Editar, duplicar, favoritar. */
import { useEffect, useState } from "react";
import { Copy, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { fmt, recipeToFood, type RecipeDef } from "@porcao/core";
import { api } from "@/lib/api-client";
import { RecipeForm } from "@/components/RecipeForm";
import { useConfirm } from "@/components/ConfirmDialog";
import { Sheet } from "./Sheet";

export type Recipe = { id: string; name: string; favorite: boolean; definition: RecipeDef };

export function RecipesTab() {
  const [list, setList] = useState<Recipe[]>([]);
  const [editing, setEditing] = useState<Recipe | "nova" | null>(null);
  const [fav, setFav] = useState(false);
  const [q, setQ] = useState("");
  const { confirm, dialog } = useConfirm();
  const load = () => api<Recipe[]>("/recipes").then(setList);
  useEffect(() => { load(); }, []);
  const shown = list.filter((r) => (!fav || r.favorite) && (!q || r.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="space-y-3">
      {dialog}
      {editing && (
        <Sheet wide title={editing === "nova" ? "Nova receita" : "Editar receita"} onClose={() => setEditing(null)} testId="receita-popup">
          <RecipeForm initial={editing === "nova" ? undefined : editing} onSaved={() => { setEditing(null); load(); }} onCancel={() => setEditing(null)} />
        </Sheet>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Buscar receita" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar receita" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favoritas</label>
        <button className="btn-primary ml-auto" onClick={() => setEditing("nova")}><Plus size={16} />Nova receita</button>
      </div>
      <p className="text-sm text-slate-500">A receita vira um alimento: busque pelo nome ao adicionar alimento numa refeição, ou use “Minha biblioteca” no plano do paciente.</p>
      <div className="card divide-y divide-navy-900/[0.06] p-0">
        {shown.map((r) => {
          const f = recipeToFood(r.definition);
          const k = f.nutrients.energy_kcal;
          return (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm" data-testid="receita" data-name={r.name}>
              <button className="min-w-0 text-left" onClick={() => setEditing(r)}>
                <div className="flex items-center gap-1 font-medium">{r.favorite && <Star size={13} className="fill-amber-400 text-amber-500" aria-label="favorita" />}{r.name}</div>
                <div className="text-xs text-slate-500">rende {fmt(r.definition.yieldGrams)} g · porção {fmt(r.definition.portionGrams)} g · {r.definition.ingredients.length} ingredientes{typeof k === "number" ? ` · ${fmt((k * 100) / f.basisGrams)} kcal / 100 g` : ""}</div>
              </button>
              <div className="flex items-center gap-0.5">
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={r.favorite ? `Desfavoritar ${r.name}` : `Favoritar ${r.name}`} aria-pressed={r.favorite} onClick={async () => { await api(`/recipes/${r.id}`, { method: "PATCH", body: { favorite: !r.favorite } }); load(); }}><Star size={15} className={r.favorite ? "fill-amber-400 text-amber-500" : ""} /></button>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${r.name}`} onClick={() => setEditing(r)}><Pencil size={15} /></button>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Duplicar ${r.name}`} onClick={async () => { await api(`/recipes/${r.id}/duplicate`, { body: {} }); load(); }}><Copy size={15} /></button>
                <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Excluir ${r.name}`} onClick={() => confirm({ title: `Excluir “${r.name}”?`, danger: true, confirmLabel: "Excluir", message: "A receita sai da sua biblioteca. Refeições e dietas que já a usam guardam uma cópia e não mudam.", onConfirm: async () => { await api(`/recipes/${r.id}`, { method: "PATCH", body: { archived: true } }); load(); } })}><Trash2 size={15} /></button>
              </div>
            </div>
          );
        })}
        {!shown.length && <p className="px-4 py-3 text-sm text-slate-500">{list.length ? "Nenhuma receita com esse filtro." : "Nenhuma receita ainda."}</p>}
      </div>
    </div>
  );
}
