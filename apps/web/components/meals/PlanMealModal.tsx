"use client";
/**
 * Plano alimentar › "Adicionar refeição" / "Editar refeição" (como no Dietbox): Minha biblioteca (refeições e
 * receitas prontas), Salvar como modelo, Horário, Descrição, Alimentos selecionados e Observação.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Save } from "lucide-react";
import { computeItems, filterLibrary, fmt, matchesQuery, MEAL_CATEGORIES, recipeToFood, type MealCategory, type MealItem, type MealTemplateSummary, type NutrientValue, type OptionOrigin, type RecipeDef } from "@porcao/core";
import { api } from "@/lib/api-client";
import { MealItemsTable } from "./MealItemsTable";
import { Sheet } from "./Sheet";

export interface PlanMealDraft { time: string; category: MealCategory; label: string; notes: string; name: string; items: MealItem[]; origin: OptionOrigin | null }

const newId = () => `it_${Math.random().toString(36).slice(2, 10)}`;

export function PlanMealModal({ initial, editing, alt, templates, onClose, onSave, onTemplateSaved, level = 0, openItemId }: {
  initial: PlanMealDraft; editing?: boolean; alt?: boolean; templates: MealTemplateSummary[]; level?: number;
  onClose: () => void; onSave: (d: PlanMealDraft) => void; onTemplateSaved?: (t: MealTemplateSummary) => void;
  /** alimento clicado no cardápio: abre a refeição já com a edição dele */ openItemId?: string;
}) {
  const [d, setD] = useState(initial);
  const lastTime = useRef(initial.time);
  // "Minha biblioteca" começa fechada (Jorge, 16/12): abre no botão
  const [loading, setLoading] = useState(false);
  const [libTab, setLibTab] = useState<"refeicoes" | "receitas">("refeicoes");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<MealCategory | "">("");
  const [fav, setFav] = useState(false);
  const [recipes, setRecipes] = useState<{ id: string; name: string; favorite: boolean; definition: RecipeDef }[] | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const shown = useMemo(() => filterLibrary(templates, { query: q, category: cat, favoritesOnly: fav, tags: [] }), [templates, q, cat, fav]);
  const recipesShown = (recipes ?? []).filter((r) => (!fav || r.favorite) && matchesQuery(r.name, q));
  useEffect(() => {
    if (loading && libTab === "receitas" && !recipes) api<{ id: string; name: string; favorite: boolean; definition: RecipeDef }[]>("/recipes").then(setRecipes).catch(() => setRecipes([]));
  }, [loading, libTab, recipes]);

  /** Carregar = substitui os alimentos e a observação; Somar = acrescenta os dois ao que já está aqui (Jorge, 30/12). */
  function load(t: MealTemplateSummary, mode: "carregar" | "somar" = "carregar") {
    const v = t.currentVersion;
    const items = v.items.map((i) => ({ ...structuredClone(i), id: newId() }));
    if (mode === "somar" && d.items.length) {
      const extra = t.notes?.trim() ?? "";
      setD({ ...d, items: [...d.items, ...items], notes: !extra || d.notes.includes(extra) ? d.notes : [d.notes.trim(), extra].filter(Boolean).join("\n"), origin: null });
      setMsg(`Alimentos de “${t.name}” somados a esta refeição.`);
      return;
    }
    setD({ ...d, name: t.name, category: (t.category as MealCategory) ?? d.category, label: d.label || MEAL_CATEGORIES[t.category as MealCategory] || d.label, notes: t.notes?.trim() ? t.notes : d.notes,
      items, origin: { templateId: t.id, versionId: v.id, versionNumber: v.versionNumber, templateName: t.name } });
    setLoading(false); setMsg(`“${t.name}” carregada. Edite à vontade: a refeição salva na biblioteca não muda.`);
  }
  async function addRecipe(r: { id: string; name: string; definition: RecipeDef }) {
    setErr("");
    try {
      const [item] = await api<MealItem[]>("/library/items", { body: { items: [{ foodId: `recipe:${r.id}`, quantity: 1, unit: "porcao", measureLabel: r.definition.portionLabel ?? "porção" }] } });
      setD({ ...d, items: [...d.items, { ...item, id: newId() }], name: d.name || r.name });
      setMsg(`${r.name} (1 ${r.definition.portionLabel ?? "porção"}) adicionada.`);
    } catch (e) { setErr((e as Error).message); }
  }
  async function saveAsTemplate() {
    setErr("");
    if (!d.items.length) return setErr("Adicione alimentos antes de salvar como modelo.");
    const name = prompt("Nome do modelo de refeição:", d.name || d.label);
    if (!name) return;
    try {
      const r = await api<MealTemplateSummary>("/library", { body: { template: { name, category: d.category, tags: [], notes: d.notes || null }, items: d.items } });
      onTemplateSaved?.({ ...r, currentVersion: { ...r.currentVersion, createdAt: String(r.currentVersion.createdAt) } });
      setMsg(`Modelo “${name}” salvo em Alimentos › Refeições.`);
    } catch (e) { setErr((e as Error).message); }
  }
  function save() {
    setErr("");
    if (d.time !== "" && !/^\d{2}:\d{2}$/.test(d.time)) return setErr("Informe o horário ou marque “Sem horário”.");
    if (!d.label.trim()) return setErr("Informe a descrição (ex.: Colação).");
    if (alt && !d.items.length) return setErr("Adicione os alimentos da substituição.");
    onSave({ ...d, label: d.label.trim(), name: d.name.trim() || (alt ? `Substituição de ${d.label.trim()}` : d.label.trim()) });
  }

  return (
    <Sheet wide level={level} title={alt ? (editing ? "Editar opção de substituição" : "Nova opção de substituição") : editing ? "Editar refeição" : "Adicionar refeição"} onClose={onClose} testId="refeicao-plano" footer={<>
      {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" onClick={save}>{editing ? "Salvar alterações" : "Salvar refeição"}</button>
    </>}>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={loading ? "btn-primary" : "btn"} onClick={() => setLoading(!loading)}><BookOpen size={15} />Minha biblioteca</button>
        <button type="button" className="btn" onClick={saveAsTemplate}><Save size={15} />Salvar como modelo</button>
      </div>
      {alt && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Opção de substituição: o paciente pode trocar a refeição principal por esta. Ela não soma no total do dia.</p>}
      {msg && <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800" role="status">{msg}</p>}
      {loading && (
        <div className="space-y-2 rounded-2xl border border-navy-900/[0.06] bg-white/70 p-3" data-testid="carregar-refeicao">
          <div className="flex flex-wrap items-center gap-2">
            <div className="segmented" role="tablist" aria-label="Minha biblioteca">
              {([["refeicoes", "Refeições"], ["receitas", "Receitas"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={libTab === k} className={libTab === k ? "tab-active" : "tab"} onClick={() => setLibTab(k)}>{l}</button>)}
            </div>
            {libTab === "refeicoes" && <select className="input w-auto py-1.5 text-sm" value={cat} onChange={(e) => setCat(e.target.value as MealCategory | "")} aria-label="Tipo de refeição">
              <option value="">Tipos de refeições</option>
              {Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>}
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favoritas</label>
            <a className="btn-ghost ml-auto" href={`/alimentos?aba=${libTab}`} target="_blank" rel="noreferrer">Gerenciar</a>
          </div>
          <input className="input" placeholder={libTab === "receitas" ? "Buscar nas minhas receitas" : "Buscar nas minhas refeições"} value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Buscar na biblioteca" />
          <ul className="max-h-64 divide-y divide-navy-900/[0.06] overflow-auto">
            {libTab === "refeicoes" && shown.map((t) => { const tt = computeItems(t.currentVersion.items); return (
              <li key={t.id} className="flex items-center gap-2 px-1 py-1.5" data-testid="biblioteca-refeicao" data-name={t.name}>
                <button type="button" className="min-w-0 flex-1 rounded-lg px-1 py-0.5 text-left hover:bg-brand-50" onClick={() => load(t)} title="Carregar (substitui os alimentos)">
                  <span className="block truncate text-sm font-medium">{t.favorite ? "★ " : ""}{t.name}</span>
                  <span className="num text-[11px] text-slate-500">{MEAL_CATEGORIES[t.category as MealCategory] ?? t.category} · {t.currentVersion.items.length} alimentos · {fmt(tt.energy_kcal.value)} kcal · <span className="text-ptn">P {fmt(tt.protein_g.value, 1)}</span> · <span className="text-cho">C {fmt(tt.carbohydrate_g.value, 1)}</span> · <span className="text-lip">L {fmt(tt.lipids_g.value, 1)}</span></span>
                </button>
                <button type="button" className="btn-ghost bg-brand-50" onClick={() => load(t)}>Carregar</button>
                {d.items.length > 0 && <button type="button" className="btn-ghost" onClick={() => load(t, "somar")} title="Acrescenta os alimentos aos que já estão na refeição">Somar</button>}
              </li>
            ); })}
            {libTab === "refeicoes" && !shown.length && <li className="px-2 py-3 text-sm text-slate-500">Nenhuma refeição salva para este filtro.</li>}
            {libTab === "receitas" && recipesShown.map((r) => {
              const f = recipeToFood(r.definition);
              const portion = r.definition.portionGrams / f.basisGrams;
              const v = (x: NutrientValue | undefined, dg = 1) => (typeof x === "number" ? fmt(x * portion, dg) : "—");
              return (
                <li key={r.id} className="flex items-center gap-2 px-1 py-1.5" data-testid="biblioteca-receita" data-name={r.name}>
                  <span className="min-w-0 flex-1 px-1">
                    <span className="block truncate text-sm font-medium">{r.favorite ? "★ " : ""}{r.name}</span>
                    <span className="num text-[11px] text-slate-500">1 {r.definition.portionLabel ?? "porção"} ({fmt(r.definition.portionGrams)} g) · {v(f.nutrients.energy_kcal, 0)} kcal · <span className="text-ptn">P {v(f.nutrients.protein_g)}</span> · <span className="text-cho">C {v(f.nutrients.carbohydrate_g)}</span> · <span className="text-lip">L {v(f.nutrients.lipids_g)}</span></span>
                  </span>
                  <button type="button" className="btn-ghost bg-brand-50" onClick={() => addRecipe(r)}>Adicionar</button>
                </li>
              );
            })}
            {libTab === "receitas" && recipes && !recipesShown.length && <li className="px-2 py-3 text-sm text-slate-500">Nenhuma receita. Crie em Alimentos › Receitas.</li>}
            {libTab === "receitas" && !recipes && <li className="px-2 py-3 text-sm text-slate-500">Carregando…</li>}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
        <div><label className="label" htmlFor="pm-hora">Horário</label>
          {d.time === "" ? <div className="input flex items-center text-slate-500" data-testid="sem-horario">Sem horário</div>
            : <input id="pm-hora" type="time" className="input" value={d.time} onChange={(e) => { setD({ ...d, time: e.target.value }); if (e.target.value) lastTime.current = e.target.value; }} />}
          {/* Jorge (11/12): refeição sem horário fica acima das com horário, na ordem de criação */}
          <label className="mt-1 flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={d.time === ""} onChange={(e) => setD({ ...d, time: e.target.checked ? "" : lastTime.current || "07:00" })} data-testid="check-sem-horario" /> Sem horário</label></div>
        <div><label className="label" htmlFor="pm-tipo">Tipo</label>
          <select id="pm-tipo" className="input" value={d.category} onChange={(e) => { const c = e.target.value as MealCategory; setD({ ...d, category: c, label: !d.label || d.label === MEAL_CATEGORIES[d.category] ? MEAL_CATEGORIES[c] : d.label }); }}>
            {Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label className="label" htmlFor="pm-desc">Descrição</label><input id="pm-desc" className="input" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} placeholder="Ex.: Colação" /></div>
      </div>
      <div><span className="label">Alimentos selecionados</span><MealItemsTable level={level + 1} openItemId={openItemId} items={d.items} onChange={(items) => setD({ ...d, items })} /></div>
      <div><label className="label" htmlFor="pm-obs">Observação</label><textarea id="pm-obs" className="input" rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Ex.: Carne sem gordura; suco com a fruta nas quantidades descritas" /></div>
    </Sheet>
  );
}
