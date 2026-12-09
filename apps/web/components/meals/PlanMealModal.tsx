"use client";
/**
 * Plano alimentar › "Adicionar refeição" (como no Dietbox): Carregar refeição, Salvar como modelo,
 * Horário, Descrição, Alimentos selecionados e Observação. Também serve para editar uma refeição do plano.
 */
import { useMemo, useState } from "react";
import { BookOpen, Save } from "lucide-react";
import { computeItems, filterLibrary, fmt, MEAL_CATEGORIES, type MealCategory, type MealItem, type MealTemplateSummary, type OptionOrigin } from "@porcao/core";
import { api } from "@/lib/api-client";
import { MealItemsTable } from "./MealItemsTable";
import { Sheet } from "./Sheet";

export interface PlanMealDraft { time: string; category: MealCategory; label: string; notes: string; name: string; items: MealItem[]; origin: OptionOrigin | null }

const newId = () => `it_${Math.random().toString(36).slice(2, 10)}`;

export function PlanMealModal({ initial, editing, templates, onClose, onSave, onTemplateSaved, level = 0 }: {
  initial: PlanMealDraft; editing?: boolean; templates: MealTemplateSummary[]; level?: number;
  onClose: () => void; onSave: (d: PlanMealDraft) => void; onTemplateSaved?: (t: MealTemplateSummary) => void;
}) {
  const [d, setD] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const shown = useMemo(() => filterLibrary(templates, { query: q, category: "", favoritesOnly: false, tags: [] }), [templates, q]);

  function load(t: MealTemplateSummary) {
    const v = t.currentVersion;
    setD({ ...d, name: t.name, category: (t.category as MealCategory) ?? d.category, label: d.label || MEAL_CATEGORIES[t.category as MealCategory] || d.label, notes: d.notes || t.notes || "",
      items: v.items.map((i) => ({ ...structuredClone(i), id: newId() })), origin: { templateId: t.id, versionId: v.id, versionNumber: v.versionNumber, templateName: t.name } });
    setLoading(false); setMsg(`“${t.name}” carregada. Edite à vontade: a refeição salva na biblioteca não muda.`);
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
    if (!/^\d{2}:\d{2}$/.test(d.time)) return setErr("Informe o horário.");
    if (!d.label.trim()) return setErr("Informe a descrição (ex.: Colação).");
    onSave({ ...d, label: d.label.trim(), name: d.name.trim() || d.label.trim() });
  }

  return (
    <Sheet wide level={level} title={editing ? "Editar refeição" : "Adicionar refeição"} onClose={onClose} testId="refeicao-plano" footer={<>
      {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" onClick={save}>{editing ? "Salvar alterações" : "Salvar refeição"}</button>
    </>}>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={loading ? "btn-primary" : "btn"} onClick={() => setLoading(!loading)}><BookOpen size={15} />Carregar refeição</button>
        <button type="button" className="btn" onClick={saveAsTemplate}><Save size={15} />Salvar como modelo</button>
      </div>
      {msg && <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800" role="status">{msg}</p>}
      {loading && (
        <div className="space-y-2 rounded-2xl border border-navy-900/[0.06] bg-white/70 p-3" data-testid="carregar-refeicao">
          <input className="input" placeholder="Buscar nas minhas refeições" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Buscar nas minhas refeições" />
          <ul className="max-h-60 divide-y divide-navy-900/[0.06] overflow-auto">
            {shown.map((t) => { const tt = computeItems(t.currentVersion.items); return (
              <li key={t.id}><button type="button" className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left hover:bg-brand-50" onClick={() => load(t)}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{t.name}</span><span className="text-[11px] text-slate-500">{MEAL_CATEGORIES[t.category as MealCategory] ?? t.category} · {t.currentVersion.items.length} alimentos</span></span>
                <span className="num shrink-0 text-xs text-slate-600">{fmt(tt.energy_kcal.value)} kcal · P {fmt(tt.protein_g.value, 1)} · C {fmt(tt.carbohydrate_g.value, 1)} · L {fmt(tt.lipids_g.value, 1)}</span>
              </button></li>
            ); })}
            {!shown.length && <li className="px-2 py-3 text-sm text-slate-500">Nenhuma refeição salva com esse nome.</li>}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
        <div><label className="label" htmlFor="pm-hora">Horário</label><input id="pm-hora" type="time" className="input" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} /></div>
        <div><label className="label" htmlFor="pm-tipo">Tipo</label>
          <select id="pm-tipo" className="input" value={d.category} onChange={(e) => { const c = e.target.value as MealCategory; setD({ ...d, category: c, label: !d.label || d.label === MEAL_CATEGORIES[d.category] ? MEAL_CATEGORIES[c] : d.label }); }}>
            {Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label className="label" htmlFor="pm-desc">Descrição</label><input id="pm-desc" className="input" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} placeholder="Ex.: Colação" /></div>
      </div>
      <div><span className="label">Alimentos selecionados</span><MealItemsTable level={level + 1} items={d.items} onChange={(items) => setD({ ...d, items })} /></div>
      <div><label className="label" htmlFor="pm-obs">Observação</label><textarea id="pm-obs" className="input" rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Ex.: Carne sem gordura; suco com a fruta nas quantidades descritas" /></div>
    </Sheet>
  );
}
