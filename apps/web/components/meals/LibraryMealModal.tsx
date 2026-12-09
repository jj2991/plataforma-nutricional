"use client";
/** Alimentos › Refeições: criar/editar uma refeição salva num popup (descrição, horário, alimentos com opções). */
import { useState } from "react";
import { MEAL_CATEGORIES, type MealCategory, type MealItem } from "@porcao/core";
import { api } from "@/lib/api-client";
import { MealItemsTable } from "./MealItemsTable";
import { Sheet } from "./Sheet";

export interface LibraryDraft { name: string; category: MealCategory; tags: string; groupName: string; notes: string; preparation: string; items: MealItem[] }

export function LibraryMealModal({ initial, existingId, onClose, onSaved }: { initial: LibraryDraft; existingId?: string; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setErr("");
    if (!d.name.trim()) return setErr("Dê um nome para a refeição.");
    if (!d.items.length) return setErr("Adicione ao menos um alimento.");
    setBusy(true);
    try {
      const template = { name: d.name.trim(), category: d.category, tags: d.tags.split(",").map((s) => s.trim()).filter(Boolean), groupName: d.groupName || null, notes: d.notes || null, preparation: d.preparation || null };
      if (existingId) {
        await api(`/library/${existingId}`, { method: "PATCH", body: template });
        await api(`/library/${existingId}/versions`, { body: { items: d.items } });
      } else await api("/library", { body: { template, items: d.items } });
      onSaved();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Sheet wide title={existingId ? "Editar refeição" : "Nova refeição"} onClose={onClose} testId="refeicao-popup" footer={<>
      {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar refeição"}</button>
    </>}>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div><label className="label" htmlFor="lm-nome">Descrição da refeição</label><input id="lm-nome" className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Ex.: Colação — frutas e oleaginosas" autoFocus /></div>
        <div><label className="label" htmlFor="lm-tipo">Horário</label>
          <select id="lm-tipo" className="input" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as MealCategory })}>{Object.entries(MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      </div>
      <div><span className="label">Alimentos selecionados</span><MealItemsTable items={d.items} onChange={(items) => setD({ ...d, items })} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="lm-obs">Observação</label><textarea id="lm-obs" className="input" rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Aparece para o paciente junto da refeição" /></div>
        <div><label className="label" htmlFor="lm-prep">Modo de preparo</label><textarea id="lm-prep" className="input" rows={2} value={d.preparation} onChange={(e) => setD({ ...d, preparation: e.target.value })} /></div>
        <div><label className="label" htmlFor="lm-tags">Tags (separe por vírgula)</label><input id="lm-tags" className="input" value={d.tags} onChange={(e) => setD({ ...d, tags: e.target.value })} placeholder="hipertrofia, rápido" /></div>
        <div><label className="label" htmlFor="lm-grupo">Grupo de versões (opcional)</label><input id="lm-grupo" className="input" value={d.groupName} onChange={(e) => setD({ ...d, groupName: e.target.value })} /></div>
      </div>
      {existingId && <p className="text-[11px] text-slate-500">Salvar cria uma nova versão. Dietas já montadas ou publicadas continuam como estavam.</p>}
    </Sheet>
  );
}
