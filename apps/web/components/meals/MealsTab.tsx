"use client";
/** Alimentos › Refeições: refeições prontas (com opções escritas por item). Criar e editar em popup. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { duplicateItems, filterLibrary, MEAL_CATEGORIES, type MealCategory } from "@porcao/core";
import { api } from "@/lib/api-client";
import { MealCard, type Template } from "@/components/library";
import { LibraryMealModal, type LibraryDraft } from "./LibraryMealModal";

const EMPTY: LibraryDraft = { name: "", category: "cafe", tags: "", groupName: "", notes: "", preparation: "", items: [] };

export function MealsTab() {
  const [list, setList] = useState<Template[]>([]);
  const [q, setQ] = useState(""); const [cat, setCat] = useState<MealCategory | "">(""); const [fav, setFav] = useState(false); const [tag, setTag] = useState(""); const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<{ id?: string; draft: LibraryDraft } | null>(null);
  const load = useCallback(() => api<Template[]>(`/library${archived ? "?archived=1" : ""}`).then(setList), [archived]);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => filterLibrary(list, { query: q, category: cat, favoritesOnly: fav, tags: tag ? [tag] : [], includeArchived: archived }), [list, q, cat, fav, tag, archived]);
  const tags = useMemo(() => [...new Set(list.flatMap((t) => t.tags))].sort(), [list]);
  const toDraft = (t: Template, copy = false): LibraryDraft => ({ name: copy ? `${t.name} (cópia)` : t.name, category: t.category as MealCategory, tags: t.tags.join(", "), groupName: t.groupName ?? "", notes: t.notes ?? "", preparation: t.preparation ?? "", items: copy ? duplicateItems(t.currentVersion.items) : t.currentVersion.items });

  return (
    <div className="space-y-3">
      {editing && <LibraryMealModal initial={editing.draft} existingId={editing.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Buscar por refeição ou alimento" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value as MealCategory | "")} aria-label="Horário"><option value="">Todos os horários</option>{Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {tags.length > 0 && <select className="input w-auto" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag"><option value="">Todas as tags</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>}
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favoritas</label>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Arquivadas</label>
        <button className="btn-primary ml-auto" onClick={() => setEditing({ draft: EMPTY })}><Plus size={16} />Nova refeição</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((t) => (
          <MealCard key={t.id} t={t} all={list} onPreview={() => setEditing({ id: t.id, draft: toDraft(t) })} actions={<>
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
