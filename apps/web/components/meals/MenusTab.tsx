"use client";
/** Alimentos › Cardápios: dias inteiros prontos. Criar do zero, editar, excluir; também dá para salvar um dia do plano de um paciente. */
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import * as E from "@porcao/core";
import { computeDay, fmt, itemText, MEAL_CATEGORIES, referenceOption, type MealSlot, type MealTemplateSummary, type PlanDocument } from "@porcao/core";
import { api } from "@/lib/api-client";
import { useConfirm } from "@/components/ConfirmDialog";
import { PlanMealModal, type PlanMealDraft } from "./PlanMealModal";
import { Sheet } from "./Sheet";

export type DayTpl = { id: string; name: string; document: PlanDocument; createdAt: string };

export function MenusTab() {
  const [list, setList] = useState<DayTpl[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<DayTpl | "novo" | null>(null);
  const { confirm, dialog } = useConfirm();
  const load = useCallback(() => api<DayTpl[]>("/day-templates").then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-3">
      {dialog}
      {editing && <MenuEditor initial={editing === "novo" ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">Cardápio é um dia inteiro pronto, para carregar no plano alimentar de um paciente.</p>
        <button className="btn-primary" onClick={() => setEditing("novo")}><Plus size={16} />Novo cardápio</button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {(list ?? []).map((t) => {
          const day = t.document.days[0];
          const tot = day ? computeDay(day, {}) : null;
          return (
            <div key={t.id} className="card p-4" data-testid="cardapio" data-name={t.name}>
              <div className="flex items-start justify-between gap-2">
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === t.id ? null : t.id)}>
                  <span className="font-semibold">{t.name}</span>
                  {tot && <span className="num block text-xs text-slate-600">{fmt(tot.energy_kcal.value)} kcal · <span className="text-ptn">P {fmt(tot.protein_g.value, 1)}</span> · <span className="text-cho">C {fmt(tot.carbohydrate_g.value, 1)}</span> · <span className="text-lip">L {fmt(tot.lipids_g.value, 1)}</span></span>}
                </button>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${t.name}`} onClick={() => setEditing(t)}><Pencil size={15} /></button>
                <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Excluir ${t.name}`} onClick={() => confirm({ title: `Excluir “${t.name}”?`, danger: true, confirmLabel: "Excluir", message: "O cardápio sai da sua biblioteca. Planos que já o usaram não mudam.", onConfirm: async () => { await api(`/day-templates/${t.id}`, { method: "DELETE" }); load(); } })}><Trash2 size={15} /></button>
              </div>
              <div className="mt-1 text-xs text-slate-500">{day?.slots.map((s) => E.slotHeading(s, " ")).join(" · ")}</div>
              {open === t.id && day && (
                <div className="mt-2 space-y-2 text-sm">
                  {day.slots.map((s) => (
                    <div key={s.id}><div className="text-xs font-semibold uppercase text-slate-500">{E.slotHeading(s)}</div>
                      <ul className="ml-1">{referenceOption(s)?.items.map((i) => { const x = itemText(i); return <li key={i.id}>{x.text}{x.quantity ? ` — ${x.quantity}` : ""}</li>; })}</ul></div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {list && !list.length && <p className="text-sm text-slate-500">Nenhum cardápio ainda. Clique em “Novo cardápio”.</p>}
      </div>
    </div>
  );
}

function blankDoc(name: string): PlanDocument {
  return E.addDay(E.emptyPlan(), name).doc;
}

/** Montar um cardápio: nome + refeições (cada uma com tipo, horário, descrição, alimentos e observação). */
function MenuEditor({ initial, onClose, onSaved }: { initial?: DayTpl; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [doc, setDoc] = useState<PlanDocument>(() => (initial?.document.days.length ? { ...initial.document, days: [initial.document.days[0]] } : blankDoc("Cardápio")));
  const [templates, setTemplates] = useState<MealTemplateSummary[]>([]);
  const [meal, setMeal] = useState<{ slotId?: string; draft: PlanMealDraft } | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api<MealTemplateSummary[]>("/library").then(setTemplates).catch(() => {}); }, []);
  const day = doc.days[0];
  const tot = computeDay(day, {});

  function openNew() {
    const last = [...day.slots].reverse().find((s) => s.time)?.time;
    const next = last ? `${String(Math.min(23, Number(last.slice(0, 2)) + 3)).padStart(2, "0")}:00` : "07:00";
    setMeal({ draft: { time: next, category: "cafe", label: MEAL_CATEGORIES.cafe, notes: "", name: "", items: [], origin: null } });
  }
  function openEdit(s: MealSlot) {
    const o = referenceOption(s);
    setMeal({ slotId: s.id, draft: { time: s.time, category: s.category, label: s.label, notes: s.notes ?? "", name: o?.name ?? s.label, items: o?.items ?? [], origin: o?.origin ?? null } });
  }
  function saveMeal(m: PlanMealDraft) {
    let x = doc; let sid = meal?.slotId;
    if (!sid) { const r = E.addSlot(x, day.id, m.category, m.time, m.label); x = r.doc; sid = r.slotId; }
    x = E.updateSlot(x, day.id, sid, { label: m.label, time: m.time, category: m.category, notes: m.notes.trim() || null });
    const s = x.days[0].slots.find((ss) => ss.id === sid);
    const ref = s ? referenceOption(s) : null;
    if (ref) x = E.setOptionItems(x, day.id, sid, ref.id, m.items, m.name);
    else if (m.items.length) x = E.replaceReference(x, day.id, sid, { ...E.newAdHocOption(m.name, m.items), origin: m.origin, modified: false });
    setDoc({ ...x, days: [{ ...x.days[0], slots: E.sortSlots(x.days[0].slots) }] });
    setMeal(null);
  }
  async function save() {
    setErr("");
    if (!name.trim()) return setErr("Dê um nome para o cardápio.");
    if (!day.slots.length) return setErr("Adicione ao menos uma refeição.");
    setBusy(true);
    const document = { ...doc, days: [{ ...day, name: name.trim() }] };
    try {
      if (initial) await api(`/day-templates/${initial.id}`, { method: "PUT", body: { name, document } });
      else await api("/day-templates", { body: { name, document } });
      onSaved();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <>
      <Sheet wide title={initial ? "Editar cardápio" : "Novo cardápio"} onClose={onClose} testId="cardapio-popup" footer={<>
        {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar cardápio"}</button>
      </>}>
        <div><label className="label" htmlFor="cd-nome">Nome do cardápio</label><input id="cd-nome" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Dia de treino — 2.400 kcal" /></div>
        <div className="num rounded-xl bg-white/70 px-3 py-2 text-sm" data-testid="total-cardapio">Total do dia: <b>{fmt(tot.energy_kcal.value)} kcal</b> · <span className="text-ptn">P {fmt(tot.protein_g.value, 1)} g</span> · <span className="text-cho">C {fmt(tot.carbohydrate_g.value, 1)} g</span> · <span className="text-lip">L {fmt(tot.lipids_g.value, 1)} g</span></div>
        <div className="space-y-2">
          {day.slots.map((s) => {
            const o = referenceOption(s);
            const t = o ? E.computeItems(o.items) : null;
            return (
              <div key={s.id} className="flex items-start gap-2 rounded-2xl border border-navy-900/[0.06] bg-white/70 p-3" data-testid="cardapio-refeicao" data-slot={s.label}>
                <button className="min-w-0 flex-1 text-left" onClick={() => openEdit(s)}>
                  <div className="text-sm font-semibold">{E.slotHeading(s)} <span className="font-normal text-slate-500">({MEAL_CATEGORIES[s.category]})</span></div>
                  <div className="text-xs text-slate-600">{o?.items.map((i) => itemText(i).text).join("; ") || "Sem alimentos"}</div>
                  {t && <div className="num text-[11px] text-slate-500">{fmt(t.energy_kcal.value)} kcal · P {fmt(t.protein_g.value, 1)} · C {fmt(t.carbohydrate_g.value, 1)} · L {fmt(t.lipids_g.value, 1)}</div>}
                </button>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${s.label}`} onClick={() => openEdit(s)}><Pencil size={14} /></button>
                <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Remover ${s.label}`} onClick={() => setDoc(E.removeSlot(doc, day.id, s.id))}><Trash2 size={14} /></button>
              </div>
            );
          })}
          {!day.slots.length && <p className="text-sm text-slate-500">Nenhuma refeição ainda.</p>}
          <button className="btn" onClick={openNew}><Plus size={15} />Adicionar refeição</button>
        </div>
      </Sheet>
      {meal && <PlanMealModal level={1} initial={meal.draft} editing={!!meal.slotId} templates={templates} onClose={() => setMeal(null)} onSave={saveMeal} onTemplateSaved={(t) => setTemplates((ts) => [...ts, t])} />}
    </>
  );
}
