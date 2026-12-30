"use client";
/**
 * Tabela de alimentos da refeição (como no Dietbox): descrição, PTN, CHO, LIP, kcal, quantidade; total no rodapé.
 * Clicar no alimento abre a edição; o ícone ⋮⋮ arrasta para mudar a ordem (ou setas ↑/↓ com ele focado).
 */
import { useState } from "react";
import { GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { computeItem, computeItems, describeQuantity, fmt, itemText, type MealItem } from "@porcao/core";
import { AddFoodModal } from "./AddFoodModal";

export function MealItemsTable({ items, onChange, level = 1, openItemId }: { items: MealItem[]; onChange: (items: MealItem[]) => void; level?: number; /** já abre a edição deste alimento */ openItemId?: string }) {
  const [edit, setEdit] = useState<MealItem | "novo" | null>(() => items.find((i) => i.id === openItemId) ?? null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const tot = computeItems(items);
  const move = (id: string, to: number) => {
    const from = items.findIndex((x) => x.id === id);
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    const next = [...items]; const [it] = next.splice(from, 1); next.splice(to, 0, it); onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-2xl border border-navy-900/[0.06] bg-white/70">
        <table className="num w-full min-w-[640px] text-sm" data-testid="tabela-refeicao">
          <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="w-7" /><th className="px-2 py-2">Alimento</th><th className="px-2 py-2 text-right">Proteínas</th><th className="px-2 py-2 text-right">Carboidratos</th><th className="px-2 py-2 text-right">Lipídeos</th><th className="px-2 py-2 text-right">Calorias</th><th className="px-2 py-2 text-right">Quantidade</th><th className="w-16" />
          </tr></thead>
          <tbody>
            {items.map((i) => {
              const r = computeItem(i);
              const t = itemText(i);
              return (
                <tr key={i.id} className={`border-t border-navy-900/[0.06] align-top transition ${drag === i.id ? "opacity-40" : ""} ${over === i.id && drag && drag !== i.id ? "bg-brand-50" : ""}`} data-testid="item-row" data-food={i.food.name}
                  onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(i.id); } }}
                  onDrop={(e) => { e.preventDefault(); if (drag) move(drag, items.findIndex((x) => x.id === i.id)); setDrag(null); setOver(null); }}>
                  <td className="py-2 pl-1">
                    <button type="button" draggable aria-label={`Mover ${i.food.name}`} title="Arraste para mudar a ordem (ou use ↑/↓)" className="cursor-grab rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-navy-900 active:cursor-grabbing"
                      onDragStart={(e) => { setDrag(i.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", i.id); }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      onKeyDown={(e) => { const idx = items.findIndex((x) => x.id === i.id); if (e.key === "ArrowUp") { e.preventDefault(); move(i.id, idx - 1); } if (e.key === "ArrowDown") { e.preventDefault(); move(i.id, idx + 1); } }}>
                      <GripVertical size={15} />
                    </button>
                  </td>
                  <td className="cursor-pointer px-2 py-2 hover:bg-brand-50/60" onClick={() => setEdit(i)} title="Clique para editar">
                    <div className="whitespace-pre-line font-medium text-navy-900">{t.text}</div>
                    {i.note && <div className="text-[11px] text-slate-500">base do cálculo: {i.food.name} · {describeQuantity(i)}</div>}
                  </td>
                  <td className="px-2 py-2 text-right">{fmt(r.totals.protein_g.value, 1)} g</td>
                  <td className="px-2 py-2 text-right">{fmt(r.totals.carbohydrate_g.value, 1)} g</td>
                  <td className="px-2 py-2 text-right">{fmt(r.totals.lipids_g.value, 1)} g</td>
                  <td className="px-2 py-2 text-right">{fmt(r.totals.energy_kcal.value)} kcal</td>
                  <td className="px-2 py-2 text-right">{r.grams !== null ? `${fmt(r.grams, 1)} g` : "—"}</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right">
                    <button type="button" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${i.food.name}`} onClick={() => setEdit(i)}><Pencil size={14} /></button>
                    <button type="button" className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Remover ${i.food.name}`} onClick={() => onChange(items.filter((x) => x.id !== i.id))}><Trash2 size={14} /></button>
                  </td>
                </tr>
              );
            })}
            {!items.length && <tr><td colSpan={8} className="px-3 py-4 text-center text-sm text-slate-400">Nenhum alimento ainda. Clique em “Adicionar alimento”.</td></tr>}
          </tbody>
          {items.length > 0 && <tfoot><tr className="border-t-2 border-navy-900/10 font-semibold" data-testid="total-refeicao">
            <td /><td className="px-2 py-2 text-xs uppercase text-slate-500">Total</td>
            <td className="px-2 py-2 text-right">{fmt(tot.protein_g.value, 1)} g</td><td className="px-2 py-2 text-right">{fmt(tot.carbohydrate_g.value, 1)} g</td><td className="px-2 py-2 text-right">{fmt(tot.lipids_g.value, 1)} g</td>
            <td className="px-2 py-2 text-right">{fmt(tot.energy_kcal.value)} kcal</td><td className="px-2 py-2 text-right">{fmt(items.reduce((s, i) => s + (computeItem(i).grams ?? 0), 0), 1)} g</td><td />
          </tr></tfoot>}
        </table>
      </div>
      <button type="button" className="btn" onClick={() => setEdit("novo")}><Plus size={15} />Adicionar alimento</button>
      {edit && <AddFoodModal level={level} initial={edit === "novo" ? undefined : edit} onClose={() => setEdit(null)}
        onSave={(it, keep) => { onChange(edit === "novo" ? [...items, it] : items.map((x) => (x.id === it.id ? it : x))); if (!keep) setEdit(null); }} />}
    </div>
  );
}
