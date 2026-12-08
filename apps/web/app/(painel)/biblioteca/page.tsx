"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { filterLibrary, MEAL_CATEGORIES, duplicateItems, type MealCategory } from "@porcao/core";
import { api } from "@/lib/api-client";
import { MealCard, TemplateForm, type Template, type TemplateDraft } from "@/components/library";
import { RecipeForm } from "@/components/RecipeForm";

const EMPTY: TemplateDraft = { name: "", category: "almoco", tags: "", groupName: "", notes: "", preparation: "", items: [] };

export default function Biblioteca() {
  const [list, setList] = useState<Template[]>([]);
  const [q, setQ] = useState(""); const [cat, setCat] = useState<MealCategory | "">(""); const [fav, setFav] = useState(false); const [tag, setTag] = useState(""); const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<{ id?: string; draft: TemplateDraft } | null>(null);
  const [recipe, setRecipe] = useState(false);
  const [recipes, setRecipes] = useState<{ id: string; name: string; definition: { yieldGrams: number; portionGrams: number } }[]>([]);
  useEffect(() => { api("/recipes").then(setRecipes); }, [recipe]);
  const load = useCallback(() => api<Template[]>(`/library${archived ? "?archived=1" : ""}`).then(setList), [archived]);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => filterLibrary(list, { query: q, category: cat, favoritesOnly: fav, tags: tag ? [tag] : [], includeArchived: archived }), [list, q, cat, fav, tag, archived]);
  const tags = useMemo(() => [...new Set(list.flatMap((t) => t.tags))].sort(), [list]);
  const toDraft = (t: Template, copy = false): TemplateDraft => ({ name: copy ? `${t.name} (cópia)` : t.name, category: t.category, tags: t.tags.join(", "), groupName: t.groupName ?? "", notes: t.notes ?? "", preparation: t.preparation ?? "", items: copy ? duplicateItems(t.currentVersion.items) : t.currentVersion.items });

  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-semibold">Biblioteca de refeições</h1><p className="text-sm text-slate-500">Prepare refeições com quantidades definidas e use-as na consulta com um clique.</p></div>
        <div className="flex gap-2"><button className="btn" onClick={() => setRecipe(true)}>Nova receita</button><button className="btn-primary" onClick={() => setEditing({ draft: EMPTY })}>Nova refeição</button></div>
      </div>
      {editing && (
        <div className="card mb-4 p-4">
          <h2 className="mb-2 font-semibold">{editing.id ? "Editar refeição" : "Nova refeição"}</h2>
          <TemplateForm initial={editing.draft} existingId={editing.id} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
        </div>
      )}
      {recipe && <div className="card mb-4 p-4"><h2 className="mb-2 font-semibold">Nova receita</h2><RecipeForm onSaved={() => setRecipe(false)} onCancel={() => setRecipe(false)} /></div>}
      {recipes.length > 0 && <p className="mb-3 text-xs text-slate-500">Receitas: {recipes.map((r) => `${r.name} (rende ${r.definition.yieldGrams} g, porção ${r.definition.portionGrams} g)`).join(" · ")}. Busque pelo nome ao adicionar alimentos.</p>}
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Buscar por refeição ou alimento" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value as MealCategory | "")}><option value="">Todos os tipos</option>{Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="input w-auto" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">Todas as tags</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favoritas</label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Mostrar arquivadas</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((t) => (
          <MealCard key={t.id} t={t} all={list} actions={<>
            <button className="btn-ghost" onClick={() => setEditing({ id: t.id, draft: toDraft(t) })}>Editar</button>
            <button className="btn-ghost" onClick={() => setEditing({ draft: toDraft(t, true) })}>Duplicar</button>
            <button className="btn-ghost" onClick={async () => { await api(`/library/${t.id}`, { method: "PATCH", body: { favorite: !t.favorite } }); load(); }}>{t.favorite ? "Desfavoritar" : "Favoritar"}</button>
            <button className="btn-ghost" onClick={async () => { await api(`/library/${t.id}`, { method: "PATCH", body: { archived: !t.archived } }); load(); }}>{t.archived ? "Reativar" : "Arquivar"}</button>
          </>} />
        ))}
        {!shown.length && <p className="text-sm text-slate-500">Nenhuma refeição encontrada.</p>}
      </div>
    </div>
  );
}
