"use client";
import { useMemo, useState } from "react";
import { describeQuantity, diffItems, MEAL_CATEGORIES, siblings, mainItems, computeItems, type MealItem, type MealTemplateSummary, type MealCategory, type RestrictionFlag } from "@porcao/core";
import { MacroLine } from "./Nutrition";
import { FoodPicker } from "./FoodPicker";
import { api } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";

export type Template = MealTemplateSummary;

/** Cartão da biblioteca: nome, principais alimentos e quantidades, kcal/P/C/L e diferenças para versões parecidas. */
export function MealCard({ t, all, actions, flags, unknown, onPreview, selected }: { t: Template; all: Template[]; actions?: React.ReactNode; flags?: RestrictionFlag[]; unknown?: string[]; onPreview?: () => void; selected?: boolean }) {
  const totals = useMemo(() => computeItems(t.currentVersion.items), [t]);
  const sibs = useMemo(() => siblings(t, all), [t, all]);
  const shown = mainItems(t.currentVersion.items, 5);
  return (
    <div className={`card p-3 ${selected ? "ring-2 ring-brand-500" : ""}`} data-testid="meal-card" data-name={t.name}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {t.favorite && <span title="Favorita" className="text-amber-500">★</span>}
            <button type="button" className="truncate text-left text-sm font-semibold hover:underline" onClick={onPreview}>{t.name}</button>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            <span className="chip">{MEAL_CATEGORIES[t.category as MealCategory] ?? t.category}</span>
            {t.tags.map((tag) => <span key={tag} className="chip bg-brand-50 text-brand-800">{tag}</span>)}
            {t.groupName && <span className="chip">grupo: {t.groupName}</span>}
            <span className="chip">v{t.currentVersion.versionNumber}</span>
          </div>
        </div>
      </div>
      <ul className="mt-2 space-y-0.5 text-xs text-slate-700">
        {shown.map((i) => <li key={i.id} className="flex justify-between gap-2"><span className="truncate">{i.food.name}{i.food.brand ? ` (${i.food.brand})` : ""}</span><span className="num shrink-0 font-medium">{describeQuantity(i)}</span></li>)}
        {t.currentVersion.items.length > shown.length && <li className="text-slate-400">+ {t.currentVersion.items.length - shown.length} itens</li>}
      </ul>
      <MacroLine t={totals} className="mt-2" />
      {sibs.length > 0 && (
        <div className="mt-2 rounded-2xl bg-white/50 p-2 text-[11px] text-slate-600" data-testid="diff">
          {sibs.slice(0, 2).map((s) => {
            const d = diffItems(t.currentVersion.items, s.currentVersion.items);
            const changed = d.filter((x) => !x.same);
            const same = d.filter((x) => x.same);
            return (
              <div key={s.id}>
                <b>vs {s.name}:</b>{" "}
                {changed.map((x) => `${x.foodName.split(",")[0]} ${x.a ?? "—"} → ${x.b ?? "—"}`).join("; ")}
                {same.length > 0 && <span className="text-slate-400"> · igual: {same.map((x) => x.foodName.split(",")[0]).join(", ")}</span>}
              </div>
            );
          })}
        </div>
      )}
      {flags && flags.length > 0 && (
        <div className="mt-2 space-y-0.5 rounded bg-red-50 p-2 text-[11px] text-red-800" data-testid="restricao">
          {flags.map((f, i) => <div key={i}>⚠ {f.reason}{f.optionName && f.optionName !== t.name ? ` (opção ${f.optionName})` : ""}</div>)}
        </div>
      )}
      {unknown && unknown.length > 0 && (
        <div className="mt-1 rounded bg-amber-50 p-2 text-[11px] text-amber-800">Composição desconhecida: {unknown.join("; ")}</div>
      )}
      {actions && <div className="mt-2 flex flex-wrap gap-1">{actions}</div>}
    </div>
  );
}

/** Editor de itens: ajustar quantidade, remover, adicionar alimento. */
export function ItemsEditor({ items, onChange }: { items: MealItem[]; onChange: (items: MealItem[]) => void }) {
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="border-b border-navy-900/[0.06]" data-testid="item-row" data-food={i.food.name}>
              <td className="py-1 pr-2">
                <div className="font-medium">{i.food.name}{i.food.brand ? ` — ${i.food.brand}` : ""}</div>
                <div className="text-[11px] text-slate-500">{i.food.sourceRef ?? i.food.source}{i.food.preparation ? ` · ${i.food.preparation}` : ""}</div>
              </td>
              <td className="w-24 py-1">
                <input aria-label={`Quantidade de ${i.food.name}`} className="input num text-right" inputMode="decimal" defaultValue={numToInput(i.quantity)}
                  onBlur={(e) => { const q = parseNum(e.target.value) ?? 0; if (q > 0 && q !== i.quantity) onChange(items.map((x) => (x.id === i.id ? { ...x, quantity: q } : x))); }} />
              </td>
              <td className="w-28 py-1 pl-1 text-xs text-slate-500">{i.unit === "g" || i.unit === "ml" ? i.unit : `${i.measure?.label} (${i.measure?.grams} g)`}</td>
              <td className="w-8 py-1"><button type="button" className="btn-ghost text-red-700" aria-label={`Remover ${i.food.name}`} onClick={() => onChange(items.filter((x) => x.id !== i.id))}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <FoodPicker onPick={(it) => onChange([...items, it])} />
    </div>
  );
}

export interface TemplateDraft { name: string; category: MealCategory; tags: string; groupName: string; notes: string; preparation: string; items: MealItem[] }

export function TemplateForm({ initial, onSaved, onCancel, existingId }: { initial: TemplateDraft; onSaved: (id: string) => void; onCancel: () => void; existingId?: string }) {
  const [d, setD] = useState<TemplateDraft>(initial);
  const [err, setErr] = useState("");
  const totals = computeItems(d.items);
  async function save() {
    setErr("");
    try {
      const template = { name: d.name, category: d.category, tags: d.tags.split(",").map((s) => s.trim()).filter(Boolean), groupName: d.groupName || null, notes: d.notes || null, preparation: d.preparation || null };
      if (!d.items.length) throw new Error("Adicione ao menos um alimento");
      if (existingId) {
        await api(`/library/${existingId}`, { method: "PATCH", body: template });
        await api(`/library/${existingId}/versions`, { body: { items: d.items } });
        onSaved(existingId);
      } else {
        const r = await api("/library", { body: { template, items: d.items } });
        onSaved(r.id);
      }
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <div className="space-y-3" data-testid="template-form">
      <div className="grid gap-2 md:grid-cols-3">
        <div className="md:col-span-2"><label className="label" htmlFor="tf-name">Nome da refeição</label><input id="tf-name" className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Almoço — arroz, feijão e frango (A)" /></div>
        <div><label className="label" htmlFor="tf-cat">Tipo</label>
          <select id="tf-cat" className="input" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as MealCategory })}>
            {Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label className="label" htmlFor="tf-tags">Tags (vírgula)</label><input id="tf-tags" className="input" value={d.tags} onChange={(e) => setD({ ...d, tags: e.target.value })} placeholder="hipertrofia, rápido" /></div>
        <div><label className="label" htmlFor="tf-group">Grupo de versões (opcional)</label><input id="tf-group" className="input" value={d.groupName} onChange={(e) => setD({ ...d, groupName: e.target.value })} placeholder="Almoço arroz/feijão/frango" /></div>
        <div><label className="label" htmlFor="tf-notes">Observações</label><input id="tf-notes" className="input" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></div>
      </div>
      <div><label className="label" htmlFor="tf-prep">Modo de preparo</label><textarea id="tf-prep" className="input" rows={2} value={d.preparation} onChange={(e) => setD({ ...d, preparation: e.target.value })} /></div>
      <ItemsEditor items={d.items} onChange={(items) => setD({ ...d, items })} />
      <div className="flex items-center justify-between rounded-md bg-slate-50 p-2"><span className="text-xs font-semibold uppercase text-slate-500">Total da refeição</span><MacroLine t={totals} /></div>
      {existingId && <p className="text-[11px] text-slate-500">Salvar cria uma nova versão. Dietas já montadas ou publicadas continuam com as quantidades que tinham.</p>}
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2"><button type="button" className="btn-primary" onClick={save}>Salvar na biblioteca</button><button type="button" className="btn" onClick={onCancel}>Cancelar</button></div>
    </div>
  );
}
