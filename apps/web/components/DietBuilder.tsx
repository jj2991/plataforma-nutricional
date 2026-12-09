"use client";
/**
 * TELA PRIORITÁRIA — MONTAR DIETA
 * A. Minha biblioteca (cardápios, refeições, receitas)  B. Dia alimentar do paciente  C. Resumo nutricional
 * Toda alteração passa pelas operações puras de @porcao/core (editor.ts) e o motor
 * recalcula o dia a partir dos itens. Desfazer = voltar ao documento anterior.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as E from "@porcao/core";
import type { MealItem, MealOption, MealSlot, PlanDocument, ResolvedTargets, PatientRestrictions, MealCategory } from "@porcao/core";
import { api, ApiError } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";
import { MealCard, type Template } from "./library";
import { MacroLine, NutritionSummary } from "./Nutrition";
import { FoodPicker } from "./FoodPicker";
import { PlanMealModal, type PlanMealDraft } from "./meals/PlanMealModal";

interface Props {
  patient: { id: string; fullName: string; age: number; sex: string };
  plan: { id: string; name: string; draft: PlanDocument; revision: number; status: string; savedAt: string };
  targets: ResolvedTargets | null;
  targetInfo: { weightDate: string | null; method: string; createdAt: string } | null;
  weightKg: number | null;
  templates: Template[];
  restrictions: PatientRestrictions;
  versions: { id: string; versionNumber: number; publishedAt: string; validFrom: string }[];
  /** Data de vigência sugerida (vem da consulta, quando a dieta é criada a partir dela). */
  validFrom?: string;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DEFAULT_SLOTS: [MealCategory, string][] = [["cafe", "07:00"], ["almoco", "12:30"], ["lanche_tarde", "16:00"], ["jantar", "20:00"]];
type SaveState = "salvo" | "salvando" | "pendente" | "conflito" | "erro" | "offline";

function initialDoc(d: PlanDocument): PlanDocument {
  if (d.days.length) return d;
  let doc = d;
  const r = E.addDay(doc, "Dia de treino");
  doc = r.doc;
  for (const [c, t] of DEFAULT_SLOTS) doc = E.addSlot(doc, r.dayId, c, t).doc;
  return doc;
}

export function DietBuilder(p: Props) {
  const lsKey = `porcao:rascunho:${p.plan.id}`;
  const [hist, setHist] = useState<E.History>(() => E.historyInit(initialDoc(p.plan.draft)));
  const doc = hist.present;
  const [dayId, setDayId] = useState(doc.days[0]?.id ?? "");
  const day = doc.days.find((d) => d.id === dayId) ?? doc.days[0];
  const [slotId, setSlotId] = useState<string>(() => day?.slots.find((s) => !s.options.length)?.id ?? day?.slots[0]?.id ?? "");
  const [simulate, setSimulate] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(p.plan.revision);
  const [save, setSave] = useState<SaveState>("salvo");
  const [savedAt, setSavedAt] = useState(p.plan.savedAt);
  const [recover, setRecover] = useState<PlanDocument | null>(null);
  const [toast, setToast] = useState("");
  const [preview, setPreview] = useState<Template | null>(null);
  const [mobileTab, setMobileTab] = useState<"biblioteca" | "dia" | "resumo">("dia");
  const [templates, setTemplates] = useState(p.templates);
  const [publishing, setPublishing] = useState<null | { issues: string[]; key: string }>(null);
  const [validFrom, setValidFrom] = useState(p.validFrom ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()));
  const [versions, setVersions] = useState(p.versions);
  const [mealModal, setMealModal] = useState<null | { slotId?: string; draft: PlanMealDraft }>(null);
  const dirty = useRef(false);
  const loadedAt = useRef(Date.now());
  const firstRender = useRef(true);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2500); };

  /** Aplica uma operação com rótulo (para "Desfazer"). */
  const apply = useCallback((label: string, fn: (d: PlanDocument) => PlanDocument) => {
    setHist((h) => {
      try { return E.historyPush(h, fn(h.present), label); } catch (e) { flash((e as Error).message); return h; }
    });
  }, []);
  const undo = () => setHist((h) => { if (h.labels.length) flash(`Desfeito: ${h.labels[h.labels.length - 1]}`); return E.historyUndo(h); });

  // Recuperação após interrupção: cópia local mais nova que o servidor
  useEffect(() => {
    try {
      const raw = localStorage.getItem(lsKey);
      if (!raw) return;
      const local = JSON.parse(raw) as { doc: PlanDocument; baseRevision: number; at: string };
      // só oferece se a cópia local é de uma sessão ANTERIOR, mais nova que o servidor e diferente dele
      const fromEarlierSession = new Date(local.at).getTime() < loadedAt.current - 1000;
      if (fromEarlierSession && local.baseRevision >= p.plan.revision && JSON.stringify(local.doc) !== JSON.stringify(p.plan.draft) && new Date(local.at) > new Date(p.plan.savedAt)) setRecover(local.doc);
      else localStorage.removeItem(lsKey);
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Salvamento automático (debounce) + cópia local imediata
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; if (p.plan.draft.days.length) return; }
    dirty.current = true;
    setSave("pendente");
    try { localStorage.setItem(lsKey, JSON.stringify({ doc, baseRevision: revision, at: new Date().toISOString() })); } catch { /* cheio */ }
    const t = setTimeout(async () => {
      setSave("salvando");
      try {
        const r = await api<{ revision: number; savedAt: string }>(`/plans/${p.plan.id}/draft`, { method: "PUT", body: { draft: doc, revision } });
        setRevision(r.revision); setSavedAt(r.savedAt); setSave("salvo"); dirty.current = false;
        localStorage.removeItem(lsKey);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setSave("conflito");
        else setSave(navigator.onLine ? "erro" : "offline");
      }
    }, 800);
    return () => clearTimeout(t);
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "z" && !(e.target as HTMLElement).matches("input,textarea")) { e.preventDefault(); undo(); } };
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("beforeunload", h); window.removeEventListener("keydown", k); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => (day ? E.computeDay(day, simulate) : E.emptyTotals()), [day, simulate]);
  const simulating = Object.keys(simulate).some((sid) => day?.slots.some((s) => s.id === sid && s.referenceOptionId !== simulate[sid]));
  const slot = day?.slots.find((s) => s.id === slotId);
  const slotRef = slot ? E.referenceOption(slot) : null;

  const restrictionOf = useCallback((items: MealItem[], name: string) => E.checkItems(items, p.restrictions, name), [p.restrictions]);

  // ── Biblioteca ──
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<MealCategory | "">("");
  const [fav, setFav] = useState(false);
  const [libTab, setLibTab] = useState<"cardapios" | "refeicoes" | "receitas">("refeicoes");
  const [menus, setMenus] = useState<{ id: string; name: string; document: PlanDocument }[] | null>(null);
  const [recipes, setRecipes] = useState<{ id: string; name: string; favorite: boolean; definition: E.RecipeDef }[] | null>(null);
  useEffect(() => {
    if (libTab === "cardapios" && !menus) api<{ id: string; name: string; document: PlanDocument }[]>("/day-templates").then(setMenus).catch(() => setMenus([]));
    if (libTab === "receitas" && !recipes) api<{ id: string; name: string; favorite: boolean; definition: E.RecipeDef }[]>("/recipes").then(setRecipes).catch(() => setRecipes([]));
  }, [libTab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (slot) setCat(slot.category === "outro" ? "" : slot.category); }, [slotId]); // eslint-disable-line react-hooks/exhaustive-deps
  const libShown = useMemo(() => E.filterLibrary(templates, { query: q, category: cat, favoritesOnly: fav, tags: [] }), [templates, q, cat, fav]);
  const menusShown = (menus ?? []).filter((m) => E.matchesQuery(m.name, q));
  const recipesShown = (recipes ?? []).filter((r) => (!fav || r.favorite) && E.matchesQuery(r.name, q));

  function useMenu(m: { name: string; document: PlanDocument }, mode: "replace" | "new") {
    const src = m.document.days[0];
    if (!src || !day) return;
    if (mode === "replace") { apply(`Carregar cardápio ${m.name}`, (d) => E.replaceDaySlots(d, day.id, src)); flash(`Cardápio “${m.name}” carregado em ${day.name}`); }
    else { let id = ""; apply(`Novo dia ${m.name}`, (d) => { const r = E.appendDayFrom(d, src, m.name); id = r.dayId; return r.doc; }); setTimeout(() => id && setDayId(id), 0); flash(`Cardápio “${m.name}” adicionado como novo dia`); }
  }
  async function useRecipe(r: { id: string; name: string; definition: E.RecipeDef }) {
    if (!day || !slot) return flash("Selecione um horário no dia");
    try {
      const [item] = await api<MealItem[]>("/library/items", { body: { items: [{ foodId: `recipe:${r.id}`, quantity: 1, unit: "porcao", measureLabel: r.definition.portionLabel ?? "porção" }] } });
      const ref = E.referenceOption(slot);
      apply(`Receita ${r.name}`, (d) => (ref ? E.addItem(d, day.id, slot.id, ref.id, item) : E.replaceReference(d, day.id, slot.id, E.newAdHocOption(r.name, [item]))));
      flash(`${r.name} (1 ${r.definition.portionLabel ?? "porção"}) adicionada em ${slot.label}`);
    } catch (e) { flash((e as Error).message); }
  }

  function nextEmptySlot(after: string, d: PlanDocument) {
    const dd = d.days.find((x) => x.id === dayId);
    if (!dd) return after;
    const idx = dd.slots.findIndex((s) => s.id === after);
    const next = dd.slots.slice(idx + 1).find((s) => !s.options.length) ?? dd.slots.find((s) => !s.options.length);
    return next?.id ?? after;
  }

  function useTemplate(t: Template, mode: "set" | "alternative") {
    if (!day || !slot) return flash("Selecione um horário no dia");
    const before = slot.options.length;
    if (mode === "set") {
      let next: PlanDocument;
      try { next = E.setMealFromTemplate(doc, day.id, slot.id, t.name, t.currentVersion); } catch (e) { return flash((e as Error).message); }
      setHist((h) => E.historyPush(h, next, before ? `Trocar ${slot.label} por ${t.name}` : `Adicionar ${t.name}`));
      if (!before) setSlotId(nextEmptySlot(slot.id, next)); // segue direto para o próximo horário vazio
      flash(before ? `${slot.label}: trocado por ${t.name}` : `${t.name} adicionado em ${slot.label}`);
    } else {
      apply(`Alternativa ${t.name}`, (d) => E.offerAlternative(d, day.id, slot.id, E.optionFromTemplate(t.name, t.currentVersion)));
      flash(`Alternativa oferecida em ${slot.label} (não soma no dia)`);
    }
  }

  async function saveOptionToLibrary(o: MealOption, s: MealSlot) {
    const name = prompt("Nome da nova refeição na biblioteca:", `${o.name} (adaptada)`);
    if (!name) return;
    try {
      const r = await api("/library", { body: { template: { name, category: s.category, tags: [] }, items: o.items } });
      setTemplates((ts) => [...ts, { ...r, currentVersion: { ...r.currentVersion, createdAt: String(r.currentVersion.createdAt) } }]);
      flash(`“${name}” salva na biblioteca`);
    } catch (e) { flash((e as Error).message); }
  }

  async function startPublish() {
    if (save !== "salvo") return flash("Aguarde o salvamento do rascunho");
    const issues = await api<string[]>(`/plans/${p.plan.id}/check`, { body: { draft: doc } });
    setPublishing({ issues, key: crypto.randomUUID() });
  }
  async function confirmPublish() {
    if (!publishing) return;
    try {
      const r = await api(`/plans/${p.plan.id}/publish`, { body: { idempotencyKey: publishing.key, expectedRevision: revision, validFrom } });
      setVersions((v) => (v.some((x) => x.id === r.version.id) ? v : [{ id: r.version.id, versionNumber: r.version.versionNumber, publishedAt: r.version.publishedAt, validFrom: r.version.validFrom }, ...v]));
      setPublishing(null);
      flash(`Versão ${r.version.versionNumber} publicada para o paciente`);
    } catch (e) { flash((e as Error).message); }
  }

  /** Popup "Adicionar refeição" / "Editar refeição" (horário, descrição, alimentos com opções, observação). */
  function openNewMeal() {
    const last = day?.slots.at(-1)?.time;
    const next = last ? `${String(Math.min(23, Number(last.slice(0, 2)) + 3)).padStart(2, "0")}:00` : "07:00";
    setMealModal({ draft: { time: next, category: "outro", label: "", notes: "", name: "", items: [], origin: null } });
  }
  function openEditMeal(s: MealSlot) {
    const o = E.referenceOption(s);
    setMealModal({ slotId: s.id, draft: { time: s.time, category: s.category, label: s.label, notes: s.notes ?? "", name: o?.name ?? s.label, items: o?.items ?? [], origin: o?.origin ?? null } });
  }
  function saveMeal(m: PlanMealDraft) {
    if (!day || !mealModal) return;
    const editId = mealModal.slotId;
    let newSlot = "";
    apply(editId ? `Editar ${m.label}` : `Adicionar ${m.label}`, (d) => {
      let x = d; let sid = editId;
      if (!sid) {
        // Se o dia já tem esse horário vazio (ex.: "Almoço" padrão), preenche ele em vez de criar outro.
        const empty = x.days.find((dd) => dd.id === day.id)?.slots.find((ss) => !ss.options.length && ss.category === m.category);
        if (empty) sid = empty.id;
        else { const r = E.addSlot(x, day.id, m.category, m.time, m.label); x = r.doc; sid = r.slotId; }
        newSlot = sid;
      }
      x = E.updateSlot(x, day.id, sid, { label: m.label, time: m.time, category: m.category, notes: m.notes.trim() || null });
      const s = x.days.find((dd) => dd.id === day.id)?.slots.find((ss) => ss.id === sid);
      const ref = s ? E.referenceOption(s) : null;
      if (ref) x = E.setOptionItems(x, day.id, sid, ref.id, m.items, m.name);
      else if (m.items.length) x = E.replaceReference(x, day.id, sid, { ...E.newAdHocOption(m.name, m.items), origin: m.origin, modified: false });
      return x;
    });
    setMealModal(null);
    if (newSlot) setTimeout(() => setSlotId(newSlot), 0);
    flash(editId ? `${m.label} atualizada` : `${m.label} adicionada às ${m.time}`);
  }

  if (!day) return <div className="p-6">Plano sem cardápio. <button className="btn" onClick={() => apply("Novo cardápio", (d) => E.addDay(d, "Dia").doc)}>Criar cardápio</button></div>;

  const libraryPanel = (
    <section className="flex min-h-0 flex-col" aria-label="Minha biblioteca">
      <div className="space-y-2 border-b border-navy-900/10 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">A. Minha biblioteca</h2>
          <a className="btn-ghost" href={`/alimentos?aba=${libTab}`} target="_blank">Gerenciar</a>
        </div>
        <div className="segmented flex" role="tablist" aria-label="Minha biblioteca">
          {([["cardapios", "Cardápios"], ["refeicoes", "Refeições"], ["receitas", "Receitas"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={libTab === k} className={`flex-1 px-2 text-xs ${libTab === k ? "tab-active" : "tab"}`} onClick={() => setLibTab(k)}>{l}</button>
          ))}
        </div>
        <input className="input" placeholder={libTab === "cardapios" ? "Buscar cardápio" : libTab === "receitas" ? "Buscar receita" : "Buscar refeição ou alimento"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar na biblioteca" />
        {libTab !== "cardapios" && (
          <div className="flex flex-wrap items-center gap-2">
            {libTab === "refeicoes" && <select className="input w-auto py-1 text-xs" value={cat} onChange={(e) => setCat(e.target.value as MealCategory | "")} aria-label="Tipo de refeição">
              <option value="">Tipos de refeições</option>
              {Object.entries(E.MEAL_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>}
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favoritas</label>
          </div>
        )}
        <div className="text-xs text-slate-500">{libTab === "cardapios" ? <>Dia atual: <b className="text-brand-800">{day.name}</b></> : <>Destino: <b className="text-brand-800">{slot ? `${slot.label} · ${slot.time}` : "selecione um horário"}</b></>}</div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {libTab === "refeicoes" && <>
          {libShown.map((t) => {
            const r = restrictionOf(t.currentVersion.items, t.name);
            return (
              <MealCard key={t.id} t={t} all={templates} flags={r.flags} unknown={r.unknown.map((u) => `${u.itemName}: ${u.reason}`)} onPreview={() => setPreview(t)}
                actions={slot && slotRef ? <>
                  <button className="btn-ghost bg-brand-50 text-brand-800" onClick={() => useTemplate(t, "set")} data-action="trocar">Trocar refeição</button>
                  <button className="btn-ghost" onClick={() => useTemplate(t, "alternative")} data-action="alternativa">Oferecer alternativa</button>
                  <button className="btn-ghost" onClick={() => setPreview(t)}>Ver composição</button>
                </> : <>
                  <button className="btn-ghost bg-brand-700 text-white hover:bg-brand-800" onClick={() => useTemplate(t, "set")} disabled={!slot} data-action="adicionar">Adicionar{slot ? ` ao ${slot.label.toLowerCase()}` : ""}</button>
                  <button className="btn-ghost" onClick={() => setPreview(t)}>Ver composição</button>
                </>} />
            );
          })}
          {!libShown.length && <p className="text-sm text-slate-500">Nenhuma refeição para este filtro.</p>}
        </>}
        {libTab === "cardapios" && <>
          {menusShown.map((m) => {
            const d0 = m.document.days[0];
            const t = d0 ? E.computeDay(d0, {}) : null;
            return (
              <div key={m.id} className="card p-3" data-testid="biblioteca-cardapio" data-name={m.name}>
                <div className="text-sm font-semibold">{m.name}</div>
                {t && <div className="num text-[11px] text-slate-600">{E.fmt(t.energy_kcal.value)} kcal · <span className="text-ptn">P {E.fmt(t.protein_g.value, 1)}</span> · <span className="text-cho">C {E.fmt(t.carbohydrate_g.value, 1)}</span> · <span className="text-lip">L {E.fmt(t.lipids_g.value, 1)}</span></div>}
                <div className="mt-0.5 text-[11px] text-slate-500">{d0?.slots.map((s) => `${s.time} ${s.label}`).join(" · ")}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <button className="btn-ghost bg-brand-700 text-white hover:bg-brand-800" onClick={() => useMenu(m, "replace")}>Carregar neste dia</button>
                  <button className="btn-ghost" onClick={() => useMenu(m, "new")}>Adicionar como novo dia</button>
                </div>
              </div>
            );
          })}
          {menus && !menusShown.length && <p className="text-sm text-slate-500">Nenhum cardápio salvo. Crie em Alimentos › Cardápios ou use “Salvar dia como modelo”.</p>}
        </>}
        {libTab === "receitas" && <>
          {recipesShown.map((r) => {
            const f = E.recipeToFood(r.definition);
            const portion = r.definition.portionGrams / f.basisGrams;
            const kc = f.nutrients.energy_kcal, pt = f.nutrients.protein_g, ch = f.nutrients.carbohydrate_g, lp = f.nutrients.lipids_g;
            const v = (x: E.NutrientValue | undefined, d = 1) => (typeof x === "number" ? E.fmt(x * portion, d) : "—");
            return (
              <div key={r.id} className="card p-3" data-testid="biblioteca-receita" data-name={r.name}>
                <div className="text-sm font-semibold">{r.favorite ? "★ " : ""}{r.name}</div>
                <div className="num text-[11px] text-slate-600">1 {r.definition.portionLabel ?? "porção"} ({E.fmt(r.definition.portionGrams)} g): {v(kc, 0)} kcal · <span className="text-ptn">P {v(pt)}</span> · <span className="text-cho">C {v(ch)}</span> · <span className="text-lip">L {v(lp)}</span></div>
                <button className="btn-ghost mt-2 bg-brand-700 text-white hover:bg-brand-800" disabled={!slot} onClick={() => useRecipe(r)}>Adicionar{slot ? ` ao ${slot.label.toLowerCase()}` : ""}</button>
              </div>
            );
          })}
          {recipes && !recipesShown.length && <p className="text-sm text-slate-500">Nenhuma receita. Crie em Alimentos › Receitas.</p>}
        </>}
      </div>
    </section>
  );

  const dayPanel = (
    <section className="flex min-h-0 flex-col" aria-label="Dia alimentar">
      <div className="space-y-2 border-b border-navy-900/10 p-3">
        <div className="segmented">
          {doc.days.map((d) => (
            <button key={d.id} className={d.id === day.id ? "tab-active" : "tab"} onClick={() => { setDayId(d.id); setSimulate({}); setSlotId(d.slots[0]?.id ?? ""); }}>
              {d.name}{d.weekdays.length ? <span className="ml-1 text-[10px] text-slate-400">{d.weekdays.map((w) => WEEKDAYS[w]).join(",")}</span> : null}
            </button>
          ))}
          <button className="btn-ghost" onClick={() => { const n = prompt("Nome do cardápio (ex.: Dia de descanso):"); if (n) { let id = ""; apply(`Novo cardápio ${n}`, (d) => { const r = E.addDay(d, n); id = r.dayId; let x = r.doc; for (const [c, t] of DEFAULT_SLOTS) x = E.addSlot(x, r.dayId, c, t).doc; return x; }); setTimeout(() => id && setDayId(id), 0); } }}>+ Cardápio</button>
          <button className="btn-ghost" onClick={async () => { const n = prompt("Nome do modelo de dia:", day.name); if (n) { await api("/day-templates", { body: { name: n, document: { ...E.emptyPlan(), days: [day] } } }); flash(`Modelo “${n}” salvo`); } }}>Salvar dia como modelo</button>
          <button className="btn-ghost" onClick={() => { const n = prompt("Nome da cópia:", `${day.name} (cópia)`); if (n) { let id = ""; apply(`Copiar ${day.name}`, (d) => { const r = E.copyDay(d, day.id, n); id = r.dayId; return r.doc; }); setTimeout(() => id && setDayId(id), 0); } }}>Copiar dia</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input className="input w-40 py-1 text-xs" value={day.name} onChange={(e) => apply("Renomear cardápio", (d) => E.renameDay(d, day.id, e.target.value))} aria-label="Nome do cardápio" />
          <span className="text-slate-500">Dias:</span>
          {WEEKDAYS.map((w, i) => (
            <label key={w} className="flex items-center gap-0.5"><input type="checkbox" checked={day.weekdays.includes(i)} onChange={(e) => apply("Dias da semana", (d) => E.renameDay(d, day.id, day.name, e.target.checked ? [...day.weekdays, i].sort() : day.weekdays.filter((x) => x !== i)))} />{w}</label>
          ))}
          {doc.days.length > 1 && <button className="btn-ghost text-red-700" onClick={() => { if (confirm(`Excluir o cardápio ${day.name}?`)) { apply(`Excluir ${day.name}`, (d) => E.removeDay(d, day.id)); setDayId(doc.days.find((d) => d.id !== day.id)!.id); } }}>Excluir cardápio</button>}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {day.slots.map((s) => (
          <SlotCard key={s.id} s={s} dayId={day.id} days={doc.days} selected={s.id === slotId} onSelect={() => setSlotId(s.id)} apply={apply}
            simulateId={simulate[s.id]} setSimulate={(oid) => setSimulate((m) => { const n = { ...m }; if (oid) n[s.id] = oid; else delete n[s.id]; return n; })}
            restrictions={p.restrictions} onSaveToLibrary={(o) => saveOptionToLibrary(o, s)} onEdit={() => openEditMeal(s)} />
        ))}
        <button className="btn-primary w-full justify-center" onClick={openNewMeal} data-testid="adicionar-refeicao">+ Adicionar refeição</button>
      </div>
    </section>
  );

  const summaryPanel = (
    <section className="flex min-h-0 flex-col" aria-label="Resumo nutricional">
      <div className="border-b border-navy-900/10 p-3">
        <h2 className="text-sm font-semibold">C. Resumo do dia — {day.name}</h2>
        {p.targets ? (
          <p className="text-[11px] text-slate-500">Meta {p.targetInfo?.method === "manual" ? "manual" : "por fórmula"} · peso de referência {E.fmt(p.targets.referenceWeightKg, 1)} kg{p.targetInfo?.weightDate ? ` (${new Date(p.targetInfo.weightDate + "T12:00").toLocaleDateString("pt-BR")})` : ""} · <a className="underline" href={`/pacientes/${p.patient.id}?aba=metas`}>alterar</a></p>
        ) : <p className="text-xs text-warn">Sem meta definida. <a className="underline" href={`/pacientes/${p.patient.id}?aba=metas`}>Definir meta</a></p>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <NutritionSummary totals={totals} targets={p.targets} weightKg={p.weightKg} simulating={simulating} />
        <div className="mt-3 space-y-1">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Por refeição</div>
          {day.slots.map((s) => {
            const t = E.computeSlot(s, simulate[s.id]);
            const o = s.options.find((x) => x.id === simulate[s.id]) ?? E.referenceOption(s);
            return (
              <div key={s.id} className="rounded border border-navy-900/[0.06] p-1.5" data-testid="slot-total" data-slot={s.label}>
                <div className="flex justify-between text-xs"><span className="font-medium">{s.time} {s.label}</span><span className="truncate pl-2 text-slate-500">{o?.name ?? "vazio"}</span></div>
                <MacroLine t={t} />
              </div>
            );
          })}
        </div>
        <div className="mt-3 rounded-2xl bg-white/50 p-2 text-[11px] text-slate-600">
          kcal pela tabela: <b>{E.fmt(totals.energy_kcal.value)}</b> · kcal por 4/4/9 dos macros: <b>{E.fmt(E.atwaterKcal(totals))}</b>
          {totals.energy_kcal.value !== null && Math.abs(E.atwaterKcal(totals) - totals.energy_kcal.value) > 20 && <span className="text-warn"> (diferença de {E.fmt(Math.abs(E.atwaterKcal(totals) - totals.energy_kcal.value))} kcal entre os métodos)</span>}
        </div>
      </div>
    </section>
  );

  return (
    <div className="flex h-[calc(100vh-0px)] flex-col">
      {/* Barra superior */}
      <header className="no-print flex flex-wrap items-center gap-2 border-b border-navy-900/10 bg-white/55 backdrop-blur-xl px-3 py-2">
        <a href={`/pacientes/${p.patient.id}`} className="text-sm text-slate-500 hover:underline">← {p.patient.fullName}</a>
        <span className="text-sm font-semibold">Montar dieta · {p.plan.name}</span>
        <span className={`chip ${save === "salvo" ? "bg-green-50 text-ok" : save === "conflito" || save === "erro" ? "bg-red-50 text-over" : ""}`} data-testid="save-state" data-state={save} suppressHydrationWarning>
          {save === "salvo" ? `Rascunho salvo ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : save === "salvando" ? "Salvando…" : save === "pendente" ? "Alterações pendentes" : save === "conflito" ? "Alterado em outra janela — recarregue" : save === "offline" ? "Sem conexão: cópia local guardada" : "Erro ao salvar: cópia local guardada"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button className="btn" onClick={undo} disabled={!hist.past.length} title={hist.labels.at(-1)}>↶ Desfazer{hist.labels.length ? `: ${hist.labels.at(-1)}` : ""}</button>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={doc.showNutrientsToPatient} onChange={(e) => apply("Visibilidade de kcal/macros", (d) => ({ ...d, showNutrientsToPatient: e.target.checked }))} /> Paciente vê kcal e macros</label>
          {versions[0] && <a className="btn" href={`/api/pdf/${versions[0].id}`} target="_blank">PDF v{versions[0].versionNumber}</a>}
          <button className="btn-primary" onClick={startPublish}>Publicar</button>
        </div>
      </header>
      {recover && (
        <div className="flex items-center gap-2 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Encontramos alterações deste plano que não chegaram a ser salvas (interrupção).
          <button className="btn" onClick={() => { setHist((h) => E.historyPush(h, recover, "Recuperar rascunho")); setRecover(null); }}>Recuperar</button>
          <button className="btn-ghost" onClick={() => { localStorage.removeItem(lsKey); setRecover(null); }}>Descartar</button>
        </div>
      )}
      {publishing && (
        <div className="border-b border-brand-200 bg-brand-50 px-3 py-2 text-sm" role="dialog" aria-label="Publicar">
          <div className="font-semibold">Publicar a dieta para {p.patient.fullName}?</div>
          {publishing.issues.length ? <ul className="my-1 list-disc pl-5 text-amber-800">{publishing.issues.map((i) => <li key={i}>{i}</li>)}</ul> : <p className="text-slate-600">Nenhuma pendência encontrada.</p>}
          <label className="my-1 flex items-center gap-2 text-xs font-semibold text-slate-600">Vale a partir de <input type="date" className="input w-auto py-1" aria-label="Vale a partir de" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /> <span className="font-normal">(entra na consulta deste dia)</span></label>
          <p className="text-xs text-slate-600">O paciente verá exatamente as quantidades aprovadas. Alterações futuras na biblioteca não mudam esta versão.</p>
          <div className="mt-1 flex gap-2"><button className="btn-primary" onClick={confirmPublish}>Confirmar publicação</button><button className="btn" onClick={() => setPublishing(null)}>Cancelar</button></div>
        </div>
      )}
      {/* Abas no celular/tablet */}
      <div className="no-print flex justify-center border-b border-navy-900/10 bg-white/55 p-2 backdrop-blur-xl lg:hidden"><div className="segmented w-full">
        {(["biblioteca", "dia", "resumo"] as const).map((t) => <button key={t} className={`flex-1 ${mobileTab === t ? "tab-active" : "tab"}`} onClick={() => setMobileTab(t)}>{t === "biblioteca" ? "Minha biblioteca" : t === "dia" ? "Dia" : "Resumo"}</button>)}
      </div></div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(280px,1fr)_minmax(380px,1.6fr)_minmax(340px,1.05fr)]">
        <div className={`min-h-0 border-r border-navy-900/10 bg-slate-50 ${mobileTab === "biblioteca" ? "flex" : "hidden"} flex-col lg:flex`}>{libraryPanel}</div>
        <div className={`min-h-0 bg-white/55 backdrop-blur-xl ${mobileTab === "dia" ? "flex" : "hidden"} flex-col lg:flex`}>{dayPanel}</div>
        <div className={`min-h-0 border-l border-navy-900/10 bg-white/55 backdrop-blur-xl ${mobileTab === "resumo" ? "flex" : "hidden"} flex-col lg:flex`}>{summaryPanel}</div>
      </div>
      {/* Totais sempre visíveis no celular */}
      <div className="no-print sticky bottom-0 border-t border-navy-900/10 bg-white/55 backdrop-blur-xl px-3 py-1.5 lg:hidden" onClick={() => setMobileTab("resumo")}>
        <MacroLine t={totals} />
        {p.targets && <div className="text-[11px] text-slate-500">Meta {E.fmt(p.targets.energyKcal)} kcal · {E.fmtSigned((totals.energy_kcal.value ?? 0) - p.targets.energyKcal)} kcal</div>}
      </div>
      {preview && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/30 p-4" onClick={() => setPreview(null)}>
          <div className="card max-h-[85vh] w-full max-w-lg overflow-auto p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">{preview.name}</h3><button className="btn-ghost" onClick={() => setPreview(null)}>Fechar</button></div>
            <table className="w-full text-sm">
              <tbody>{preview.currentVersion.items.map((i) => { const r = E.computeItem(i); return (
                <tr key={i.id} className="border-b border-navy-900/[0.06]"><td className="py-1">{i.food.name}<div className="text-[11px] text-slate-500">{i.food.sourceRef ?? i.food.source}</div></td><td className="num py-1 text-right">{E.describeQuantity(i)}</td><td className="num py-1 pl-2 text-right text-xs text-slate-500">{E.fmt(r.totals.energy_kcal.value)} kcal</td></tr>
              ); })}</tbody>
            </table>
            <MacroLine t={E.computeItems(preview.currentVersion.items)} className="mt-2" />
            {preview.preparation && <p className="mt-2 text-sm text-slate-600">{preview.preparation}</p>}
          </div>
        </div>
      )}
      {mealModal && <PlanMealModal initial={mealModal.draft} editing={!!mealModal.slotId} templates={templates} onClose={() => setMealModal(null)} onSave={saveMeal}
        onTemplateSaved={(t) => setTemplates((ts) => [...ts, t])} />}
      {toast && <div className="fixed bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-md bg-slate-900 px-3 py-2 text-sm text-white shadow lg:bottom-6" role="status">{toast}</div>}
    </div>
  );
}

function SlotCard({ s, dayId, days, selected, onSelect, apply, simulateId, setSimulate, restrictions, onSaveToLibrary, onEdit }: {
  s: MealSlot; dayId: string; days: PlanDocument["days"]; selected: boolean; onSelect: () => void;
  apply: (label: string, fn: (d: PlanDocument) => PlanDocument) => void;
  simulateId?: string; setSimulate: (id: string | null) => void; restrictions: PatientRestrictions; onSaveToLibrary: (o: MealOption) => void; onEdit: () => void;
}) {
  const ref = E.referenceOption(s);
  const [adding, setAdding] = useState<string | null>(null); // optionId recebendo alimento
  const [replacing, setReplacing] = useState<{ optionId: string; itemId: string } | null>(null);
  const flags = E.checkSlot(s, restrictions).flags;
  return (
    <div className={`rounded-lg border ${selected ? "border-brand-500 ring-2 ring-brand-100" : "border-navy-900/10"} bg-white/55 backdrop-blur-xl`} data-testid="slot" data-slot={s.label} onClick={onSelect}>
      <div className="flex flex-wrap items-center gap-2 border-b border-navy-900/[0.06] px-3 py-2">
        <input className="input w-28 py-0.5 text-xs" type="time" value={s.time} aria-label={`Horário de ${s.label}`} onChange={(e) => apply(`Horário ${s.label}`, (d) => E.updateSlot(d, dayId, s.id, { time: e.target.value }))} onClick={(e) => e.stopPropagation()} />
        <input className="input w-40 py-0.5 text-sm font-semibold" value={s.label} aria-label="Nome do horário" onChange={(e) => apply("Renomear horário", (d) => E.updateSlot(d, dayId, s.id, { label: e.target.value }))} />
        {selected && <span className="chip bg-brand-100 text-brand-800">selecionado</span>}
        <div className="ml-auto flex flex-wrap gap-0.5" onClick={(e) => e.stopPropagation()}>
          <button className="btn-ghost bg-brand-50 text-brand-800" onClick={onEdit} data-action="editar-refeicao">Editar</button>
          <button className="btn-ghost" onClick={() => { const o = E.newAdHocOption(`${s.label} avulso`); apply(`Refeição avulsa em ${s.label}`, (d) => (ref ? E.offerAlternative(d, dayId, s.id, o) : E.replaceReference(d, dayId, s.id, o))); setAdding(o.id); }}>+ Avulsa</button>
          <button className="btn-ghost" onClick={() => apply(`Duplicar ${s.label}`, (d) => E.duplicateSlot(d, dayId, s.id).doc)}>Duplicar</button>
          {days.length > 1 && (
            <select className="btn-ghost" value="" aria-label="Mover para" onChange={(e) => e.target.value && apply(`Mover ${s.label}`, (d) => E.moveSlot(d, dayId, s.id, e.target.value))}>
              <option value="">Mover para…</option>{days.filter((d) => d.id !== dayId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
          <button className="btn-ghost text-red-700" onClick={() => apply(`Excluir ${s.label}`, (d) => E.removeSlot(d, dayId, s.id))}>Excluir</button>
        </div>
      </div>
      {!s.options.length && <div className="px-3 py-3 text-sm text-slate-400">Vazio — clique em Editar para montar, ou escolha uma refeição na biblioteca{selected ? "" : " (clique para selecionar)"}.</div>}
      {s.notes && <div className="px-3 pt-1.5 text-xs text-slate-600"><b>Observação:</b> {s.notes}</div>}
      {s.options.map((o) => {
        const isRef = o.id === ref?.id;
        const simulated = simulateId === o.id && !isRef;
        const t = E.computeOption(o);
        return (
          <div key={o.id} className={`px-3 py-2 ${isRef ? "" : "border-t border-dashed border-navy-900/10 bg-slate-50/60"}`} data-testid="option" data-option={o.name} data-reference={isRef ? "1" : "0"}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${isRef ? "bg-brand-700 text-white" : "bg-amber-100 text-amber-800"}`}>{isRef ? "Principal (soma no dia)" : simulated ? "Simulando" : "Alternativa (não soma)"}</span>
              <span className="text-sm font-medium">{o.name}</span>
              {o.origin && <span className="text-[11px] text-slate-400">da biblioteca v{o.origin.versionNumber}{o.modified ? " · ajustada para este paciente" : ""}</span>}
              <div className="ml-auto flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                {!isRef && <button className="btn-ghost" onClick={() => setSimulate(simulated ? null : o.id)}>{simulated ? "Parar simulação" : "Simular no total"}</button>}
                {!isRef && <button className="btn-ghost" onClick={() => { setSimulate(null); apply(`Tornar ${o.name} principal`, (d) => E.setReferenceOption(d, dayId, s.id, o.id)); }}>Tornar principal</button>}
                <button className="btn-ghost" onClick={() => onSaveToLibrary(o)}>Salvar como nova refeição na biblioteca</button>
                <button className="btn-ghost text-red-700" onClick={() => apply(`Remover ${o.name}`, (d) => E.removeOption(d, dayId, s.id, o.id))}>Remover</button>
              </div>
            </div>
            <table className="mt-1 w-full text-sm max-sm:block">
              <tbody className="max-sm:block">
                {o.items.map((i) => {
                  const r = E.computeItem(i);
                  return (
                    <Fragment key={i.id}>
                    {i.note && <tr className="max-sm:block" data-testid="plan-item-note"><td colSpan={5} className="whitespace-pre-line pt-1.5 text-sm font-medium text-navy-900 max-sm:block">{i.note}</td></tr>}
                    <tr className="group border-b border-slate-50 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-1 max-sm:py-1" data-testid="plan-item" data-food={i.food.name}>
                      <td className="py-0.5 max-sm:w-full">{i.note ? <span className="block max-w-[11rem] truncate text-[11px] text-slate-500" title={`Base do cálculo: ${i.food.name}`}>↳ {i.food.name}</span> : <>{i.food.name}{i.food.brand ? ` — ${i.food.brand}` : ""}</>}</td>
                      <td className="w-20 py-0.5" onClick={(e) => e.stopPropagation()}>
                        <input className="input num py-0.5 text-right text-xs" inputMode="decimal" key={`${i.id}-${i.quantity}`} defaultValue={numToInput(i.quantity)} aria-label={`Quantidade de ${i.food.name} em ${o.name}`}
                          onBlur={(e) => { const q = parseNum(e.target.value) ?? 0; if (q > 0 && q !== i.quantity) apply(`${i.food.name.split(",")[0]} ${i.quantity}→${q}`, (d) => E.setItemQuantity(d, dayId, s.id, o.id, i.id, q)); }}
                          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                      </td>
                      <td className="w-28 py-0.5 pl-1 text-[11px] text-slate-500 max-sm:w-auto max-sm:flex-1">{i.unit === "g" || i.unit === "ml" ? i.unit : `${i.measure?.label}`}{r.grams !== null && i.unit !== "g" ? ` (${E.fmt(r.grams)} g)` : ""}</td>
                      <td className="num w-16 py-0.5 text-right text-[11px] text-slate-500">{E.fmt(r.totals.energy_kcal.value)} kcal</td>
                      <td className="w-16 py-0.5 text-right opacity-60 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                        <button className="btn-ghost px-1" title="Trocar alimento" onClick={() => setReplacing({ optionId: o.id, itemId: i.id })}>⇄</button>
                        <button className="btn-ghost px-1 text-red-700" title="Remover" aria-label={`Remover ${i.food.name}`} onClick={() => apply(`Remover ${i.food.name.split(",")[0]}`, (d) => E.removeItem(d, dayId, s.id, o.id, i.id))}>✕</button>
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-1 flex items-center justify-between" onClick={(e) => e.stopPropagation()}>
              <button className="btn-ghost" onClick={() => setAdding(adding === o.id ? null : o.id)}>+ Alimento</button>
              <MacroLine t={t} />
            </div>
            {adding === o.id && <div className="mt-2" onClick={(e) => e.stopPropagation()}><FoodPicker onPick={(it) => { apply(`Adicionar ${it.food.name.split(",")[0]}`, (d) => E.addItem(d, dayId, s.id, o.id, it)); }} /></div>}
            {replacing?.optionId === o.id && (
              <div className="mt-2 rounded border border-brand-200 p-2" onClick={(e) => e.stopPropagation()}>
                <div className="mb-1 text-xs text-slate-500">Trocar alimento por:</div>
                <FoodPicker submitLabel="Trocar" onPick={(it) => { apply("Trocar alimento", (d) => E.replaceItem(d, dayId, s.id, o.id, replacing.itemId, it)); setReplacing(null); }} />
              </div>
            )}
          </div>
        );
      })}
      {flags.length > 0 && <div className="border-t border-red-100 bg-red-50 px-3 py-1 text-[11px] text-red-800">{flags.map((f, i) => <div key={i}>⚠ {f.reason}{f.optionName ? ` (${f.optionName})` : ""}</div>)}</div>}
    </div>
  );
}
