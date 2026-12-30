"use client";
/**
 * TELA PRIORITÁRIA — MONTAR DIETA
 * Topo: cardápios do plano (começa com um sem nome) com Novo, Duplicar e Salvar cardápio (vai para Alimentos › Cardápios).
 * Centro: as refeições do cardápio; "Editar" abre a refeição com a Minha biblioteca (refeições e receitas) dentro.
 * Direita: contagem da dieta (rosca PTN/CHO/LIP, meta × montado) e as janelas de gráfico e de distribuição.
 * Toda alteração passa pelas operações puras de @porcao/core (editor.ts) e o motor recalcula o dia.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Check, ChevronDown, Copy, History, CopyPlus, FileText, FolderDown, Pencil, Plus, Save, Table2, Trash2 } from "lucide-react";
import * as E from "@porcao/core";
import type { MealItem, MealOption, MealSlot, PlanDocument, ResolvedTargets, PatientRestrictions, MealCategory } from "@porcao/core";
import { api, ApiError } from "@/lib/api-client";
import { numToInput, parseNum } from "@/lib/num";
import { type Template } from "./library";
import { MacroLine, NutritionSummary } from "./Nutrition";
import { PlanMealModal, type PlanMealDraft } from "./meals/PlanMealModal";
import { Sheet } from "./meals/Sheet";
import { useConfirm } from "./ConfirmDialog";
import { NumberInput } from "./NumberInput";
import { DistributionTable, Legend, MacroDonut, MacroRows, MealBarChart, OtherNutrients } from "./diet/DietCharts";

interface Props {
  patient: { id: string; fullName: string; age: number | null; sex: string | null };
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

const DEFAULT_SLOTS: [MealCategory, string][] = [["cafe", "07:00"], ["almoco", "12:30"], ["lanche_tarde", "16:00"], ["jantar", "20:00"]];
type SaveState = "salvo" | "salvando" | "pendente" | "conflito" | "erro" | "offline";
type DayTpl = { id: string; name: string; document: PlanDocument };
/** Popup da refeição: nova, editar a principal, nova substituição ou editar uma substituição. */
type MealModal = { slotId?: string; optionId?: string; alt?: boolean; itemId?: string; draft: PlanMealDraft };

/** Plano novo começa com um cardápio sem nome e os horários padrão. kcal e macros não aparecem para o paciente (pedido do Jorge, 11/12). */
function initialDoc(raw: PlanDocument): PlanDocument {
  const d = raw.showNutrientsToPatient ? { ...raw, showNutrientsToPatient: false } : raw;
  if (d.days.length) return d;
  const r = E.addDay(d, "");
  let doc = r.doc;
  for (const [c, t] of DEFAULT_SLOTS) doc = E.addSlot(doc, r.dayId, c, t).doc;
  return doc;
}
export const menuName = (doc: PlanDocument, dayId: string) => {
  const i = doc.days.findIndex((d) => d.id === dayId);
  const d = doc.days[i];
  return d?.name.trim() || (doc.days.length > 1 ? `Cardápio ${i + 1} (sem nome)` : "Cardápio sem nome");
};

export function DietBuilder(p: Props) {
  const lsKey = `porcao:rascunho:${p.plan.id}`;
  const [hist, setHist] = useState<E.History>(() => E.historyInit(initialDoc(p.plan.draft)));
  const doc = hist.present;
  const [dayId, setDayId] = useState(doc.days[0]?.id ?? "");
  const day = doc.days.find((d) => d.id === dayId) ?? doc.days[0];
  const [simulate, setSimulate] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(p.plan.revision);
  const [save, setSave] = useState<SaveState>("salvo");
  const [savedAt, setSavedAt] = useState(p.plan.savedAt);
  const [recover, setRecover] = useState<PlanDocument | null>(null);
  const [toast, setToast] = useState("");
  const [mobileTab, setMobileTab] = useState<"dia" | "resumo">("dia");
  const [templates, setTemplates] = useState(p.templates);
  const [publishing, setPublishing] = useState<null | { issues: string[]; key: string }>(null);
  const [validFrom, setValidFrom] = useState(p.validFrom ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()));
  const [versions, setVersions] = useState(p.versions);
  const [mealModal, setMealModal] = useState<MealModal | null>(null);
  const [sheet, setSheet] = useState<null | "graficos" | "distribuicao">(null);
  const [menus, setMenus] = useState<DayTpl[] | null>(null);
  const [planName, setPlanName] = useState(p.plan.name);
  const { confirm, dialog } = useConfirm();
  const dirty = useRef(false);
  const dirtyRef = dirty;
  const loadedAt = useRef(Date.now());
  const firstRender = useRef(true);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2800); };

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
      const fromEarlierSession = new Date(local.at).getTime() < loadedAt.current - 1000;
      if (fromEarlierSession && local.baseRevision >= p.plan.revision && JSON.stringify(local.doc) !== JSON.stringify(p.plan.draft) && new Date(local.at) > new Date(p.plan.savedAt)) setRecover(local.doc);
      else localStorage.removeItem(lsKey);
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Salvamento automático (debounce) + cópia local imediata
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; if (p.plan.draft.days.length && !p.plan.draft.showNutrientsToPatient) return; }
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
  const baseWeightKg = p.targets?.referenceWeightKg ?? p.weightKg;
  // Jorge (11/12): o nutricionista pode trocar o peso usado no g/kg do Resumo de nutrientes (fica salvo neste navegador, por plano)
  const wKey = `porcao:peso-gkg:${p.plan.id}`;
  const [weightOverride, setWeightOverride] = useState<number | null>(null);
  useEffect(() => { const v = Number(localStorage.getItem(wKey)); if (v > 0) setWeightOverride(v); }, [wKey]);
  const changeWeight = (n: number | null) => { setWeightOverride(n && n > 0 ? n : null); try { if (n && n > 0) localStorage.setItem(wKey, String(n)); else localStorage.removeItem(wKey); } catch { /* ignora */ } };
  const weightKg = weightOverride ?? baseWeightKg;

  // ── Cardápios (topo) ──
  const loadMenus = () => api<DayTpl[]>("/day-templates").then(setMenus).catch(() => setMenus([]));
  useEffect(() => { if (!menus) loadMenus(); }, [menus]); // eslint-disable-line react-hooks/exhaustive-deps
  function newMenu() {
    let id = "";
    apply("Novo cardápio", (d) => { const r = E.addDay(d, ""); id = r.dayId; let x = r.doc; for (const [c, t] of DEFAULT_SLOTS) x = E.addSlot(x, r.dayId, c, t).doc; return x; });
    setTimeout(() => { if (id) { setDayId(id); setSimulate({}); } }, 0);
    flash("Novo cardápio criado");
  }
  function duplicateMenu() {
    if (!day) return;
    let id = "";
    const name = day.name.trim() ? `${day.name.trim()} (cópia)` : "";
    apply(`Duplicar ${menuName(doc, day.id)}`, (d) => { const r = E.copyDay(d, day.id, name); id = r.dayId; return r.doc; });
    setTimeout(() => { if (id) { setDayId(id); setSimulate({}); } }, 0);
    flash("Cardápio duplicado");
  }
  async function saveMenu() {
    if (!day) return;
    if (!day.slots.some((s) => s.options.length)) return flash("Monte ao menos uma refeição antes de salvar o cardápio");
    const n = prompt("Nome do cardápio (fica em Alimentos › Cardápios):", day.name.trim());
    if (!n?.trim()) return;
    if (!day.name.trim()) apply("Nomear cardápio", (d) => E.renameDay(d, day.id, n.trim()));
    try {
      await api("/day-templates", { body: { name: n.trim(), document: { ...E.emptyPlan(), days: [{ ...day, name: n.trim(), weekdays: [] }] } } });
      setMenus(null);
      flash(`Cardápio “${n.trim()}” salvo em Alimentos › Cardápios`);
    } catch (e) { flash((e as Error).message); }
  }
  function loadMenu(m: DayTpl) {
    const src = m.document.days[0];
    if (!src || !day) return;
    apply(`Carregar cardápio ${m.name}`, (d) => { let x = E.replaceDaySlots(d, day.id, src); if (!day.name.trim()) x = E.renameDay(x, day.id, m.name); return x; });
    flash(`Cardápio “${m.name}” carregado`);
  }
  /** Importa o último plano salvo do paciente (todas as refeições e cardápios) para esta montagem. */
  async function importLastPlan() {
    let list: { id: string; versionNumber: number; validFrom: string; document: PlanDocument }[] = [];
    try { list = await api(`/patients/${p.patient.id}/versions`); } catch (e) { return flash((e as Error).message); }
    const last = [...list].sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    if (!last?.document.days.length) return flash("Este paciente ainda não tem plano alimentar salvo para importar");
    const when = new Date(last.validFrom + "T12:00").toLocaleDateString("pt-BR");
    const run = () => {
      const src = E.clonePlan(last.document);
      apply(`Importar último plano (${when})`, (d) => ({ ...d, days: src.days, guidance: d.guidance?.trim() ? d.guidance : src.guidance }));
      setTimeout(() => { setDayId(src.days[0].id); setSimulate({}); }, 0);
      flash(`Último plano (de ${when}) importado. Ajuste à vontade.`);
    };
    if (!doc.days.some((d) => d.slots.some((x) => x.options.length))) return run();
    confirm({ title: "Importar o último plano?", confirmLabel: "Importar", message: <>As refeições desta montagem serão trocadas pelas do último plano salvo ({when}). Dá para desfazer em seguida.</>, onConfirm: run });
  }
  function removeMenu() {
    if (!day || doc.days.length < 2) return;
    confirm({ title: `Excluir ${menuName(doc, day.id)}?`, danger: true, confirmLabel: "Excluir cardápio", message: "As refeições deste cardápio saem do plano. Dá para desfazer logo em seguida.",
      onConfirm: () => { apply(`Excluir ${menuName(doc, day.id)}`, (d) => E.removeDay(d, day.id)); setDayId(doc.days.find((d) => d.id !== day.id)!.id); setSimulate({}); } });
  }
  async function renamePlan(n: string) {
    if (!n.trim() || n.trim() === p.plan.name) return;
    try { await api(`/plans/${p.plan.id}`, { method: "PUT", body: { name: n.trim() } }); flash("Nome do plano salvo"); } catch (e) { flash((e as Error).message); }
  }

  /** PDF do que está na tela: espera o salvamento automático terminar e abre o rascunho atual. */
  async function openPdf() {
    const w = window.open("about:blank", "_blank");
    for (let i = 0; i < 40 && dirtyRef.current; i++) await new Promise((r) => setTimeout(r, 250));
    const url = `/api/pdf/plano/${p.plan.id}?rascunho=1&t=${Date.now()}`;
    if (w) w.location.href = url; else window.open(url, "_blank");
  }
  async function startPublish() {
    if (save !== "salvo") return flash("Aguarde, guardando as últimas alterações…");
    const issues = await api<string[]>(`/plans/${p.plan.id}/check`, { body: { draft: doc } });
    setPublishing({ issues, key: crypto.randomUUID() });
  }
  async function confirmPublish() {
    if (!publishing) return;
    try {
      const r = await api(`/plans/${p.plan.id}/publish`, { body: { idempotencyKey: publishing.key, expectedRevision: revision, validFrom } });
      setVersions((v) => (v.some((x) => x.id === r.version.id) ? v : [{ id: r.version.id, versionNumber: r.version.versionNumber, publishedAt: r.version.publishedAt, validFrom: r.version.validFrom }, ...v]));
      setPublishing(null);
      flash(`Plano salvo (versão ${r.version.versionNumber}) e liberado no app do paciente`);
    } catch (e) { flash((e as Error).message); }
  }

  // ── Refeições ──
  function openNewMeal() {
    const last = [...(day?.slots ?? [])].reverse().find((s) => s.time)?.time;
    const next = last ? `${String(Math.min(23, Number(last.slice(0, 2)) + 3)).padStart(2, "0")}:00` : "07:00";
    setMealModal({ draft: { time: next, category: "outro", label: "", notes: "", name: "", items: [], origin: null } });
  }
  function openEditMeal(s: MealSlot, o?: MealOption | null, alt = false, itemId?: string) {
    const opt = alt ? o : E.referenceOption(s);
    setMealModal({ slotId: s.id, optionId: opt?.id, alt, itemId, draft: { time: s.time, category: s.category, label: s.label, notes: s.notes ?? "", name: opt?.name ?? (alt ? "" : s.label), items: opt?.items ?? [], origin: opt?.origin ?? null } });
  }
  function saveMeal(m: PlanMealDraft) {
    if (!day || !mealModal) return;
    const { slotId: editId, optionId, alt } = mealModal;
    apply(alt ? `Substituição em ${m.label}` : editId ? `Editar ${m.label}` : `Adicionar ${m.label}`, (d) => {
      let x = d; let sid = editId;
      if (!sid) {
        // Se o dia já tem esse horário vazio (ex.: "Almoço" padrão), preenche ele em vez de criar outro.
        const empty = x.days.find((dd) => dd.id === day.id)?.slots.find((ss) => !ss.options.length && ss.category === m.category);
        if (empty) sid = empty.id;
        else { const r = E.addSlot(x, day.id, m.category, m.time, m.label); x = r.doc; sid = r.slotId; }
      }
      x = E.updateSlot(x, day.id, sid, { label: m.label, time: m.time, category: m.category, notes: m.notes.trim() || null });
      const s = x.days.find((dd) => dd.id === day.id)?.slots.find((ss) => ss.id === sid);
      if (alt) {
        const cur = s?.options.find((o) => o.id === optionId);
        if (cur) {
          if (cur.origin?.versionId !== m.origin?.versionId) x = E.offerAlternative(E.removeOption(x, day.id, sid, cur.id), day.id, sid, { ...E.newAdHocOption(m.name, m.items), origin: m.origin, modified: false });
          else if (JSON.stringify(cur.items) !== JSON.stringify(m.items) || cur.name !== m.name) x = E.setOptionItems(x, day.id, sid, cur.id, m.items, m.name);
        } else if (m.items.length) x = E.offerAlternative(x, day.id, sid, { ...E.newAdHocOption(m.name, m.items), origin: m.origin, modified: false });
        return x;
      }
      const ref = s ? E.referenceOption(s) : null;
      const fresh = { ...E.newAdHocOption(m.name, m.items), origin: m.origin, modified: false };
      if (!ref) { if (m.items.length) x = E.replaceReference(x, day.id, sid, fresh); }
      else if (ref.origin?.versionId !== m.origin?.versionId && m.origin) x = E.replaceReference(x, day.id, sid, fresh); // carregou outra refeição da biblioteca
      else if (JSON.stringify(ref.items) !== JSON.stringify(m.items) || ref.name !== m.name) x = E.setOptionItems(x, day.id, sid, ref.id, m.items, m.name);
      return x;
    });
    setMealModal(null);
    flash(alt ? `Substituição salva em ${m.label} (não soma no dia)` : editId ? `${m.label} atualizada` : m.time ? `${m.label} adicionada às ${m.time}` : `${m.label} adicionada (sem horário)`);
  }
  function removeMeal(s: MealSlot) {
    if (!day) return;
    apply(`Excluir ${s.label}`, (d) => E.removeSlot(d, day.id, s.id));
    flash(`${s.label} excluída. Use Desfazer se foi sem querer.`);
  }
  async function saveOptionToLibrary(o: MealOption, s: MealSlot) {
    const name = prompt("Nome da nova refeição na biblioteca:", `${o.name} (adaptada)`);
    if (!name) return;
    try {
      const r = await api("/library", { body: { template: { name, category: s.category, tags: [], notes: s.notes || null }, items: o.items } });
      setTemplates((ts) => [...ts, { ...r, currentVersion: { ...r.currentVersion, createdAt: String(r.currentVersion.createdAt) } }]);
      flash(`“${name}” salva em Alimentos › Refeições`);
    } catch (e) { flash((e as Error).message); }
  }

  if (!day) return <div className="p-6">Plano sem cardápio. <button className="btn" onClick={() => apply("Novo cardápio", (d) => E.addDay(d, "").doc)}>Criar cardápio</button></div>;
  const slots = E.sortSlots(day.slots);

  const menuBar = (
    <div className="no-print space-y-2 border-b border-navy-900/10 bg-white/55 px-3 py-2.5 backdrop-blur-xl" data-testid="cardapios">
      <div className="flex flex-wrap items-center gap-2">
        {doc.days.length > 1 && (
          <div className="segmented" role="tablist" aria-label="Cardápios do plano">
            {doc.days.map((d) => <button key={d.id} role="tab" aria-selected={d.id === day.id} className={d.id === day.id ? "tab-active" : "tab"} onClick={() => { setDayId(d.id); setSimulate({}); }}>{menuName(doc, d.id)}</button>)}
          </div>
        )}
        <input className="input w-56 py-1.5 text-sm font-semibold" value={day.name} placeholder="Cardápio sem nome" aria-label="Nome do cardápio"
          onChange={(e) => apply("Renomear cardápio", (d) => E.renameDay(d, day.id, e.target.value, []))} />
        <button className="btn-ghost" onClick={newMenu} data-action="novo-cardapio"><Plus size={14} /> Novo cardápio</button>
        <button className="btn-ghost" onClick={duplicateMenu} data-action="duplicar-cardapio"><CopyPlus size={14} /> Duplicar cardápio</button>
        <button className="btn-ghost" onClick={saveMenu} data-action="salvar-cardapio" title="Guarda este cardápio em Alimentos › Cardápios para usar com outros pacientes"><Save size={14} /> Salvar cardápio</button>
        <button className="btn-ghost" onClick={importLastPlan} data-action="importar-ultimo-plano" title="Traz as refeições do último plano salvo deste paciente"><History size={14} /> Importar último plano</button>
        <label className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700"><FolderDown size={14} />
          <select className="rounded-full bg-transparent py-1.5 pr-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 focus:outline-none" value="" aria-label="Carregar cardápio salvo"
            onChange={(e) => { const m = menus?.find((x) => x.id === e.target.value); if (m) loadMenu(m); }}>
            <option value="">Carregar cardápio salvo…</option>
            {!menus && <option disabled>Carregando…</option>}
            {menus?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            {menus && !menus.length && <option disabled>Nenhum cardápio salvo</option>}
          </select>
        </label>
        {doc.days.length > 1 && <button className="btn-ghost text-red-700 hover:bg-red-50" onClick={removeMenu} data-action="excluir-cardapio"><Trash2 size={14} /> Excluir cardápio</button>}
      </div>
    </div>
  );

  const dayPanel = (
    <section className="flex min-h-0 flex-col" aria-label="Refeições do cardápio">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 lg:p-4">
        {/* Jorge (14/12): "Adicionar refeição" também no topo */}
        {slots.length > 0 && <button className="btn w-full justify-center" onClick={openNewMeal} data-testid="adicionar-refeicao-topo"><Plus size={16} /> Adicionar refeição</button>}
        {slots.map((s) => (
          <MealCard key={s.id} s={s} dayId={day.id} apply={apply}
            simulateId={simulate[s.id]} setSimulate={(oid) => setSimulate((m) => { const n = { ...m }; if (oid) n[s.id] = oid; else delete n[s.id]; return n; })}
            restrictions={p.restrictions} onSaveToLibrary={(o) => saveOptionToLibrary(o, s)}
            onEdit={(itemId) => openEditMeal(s, null, false, itemId)} onEditAlt={(o, itemId) => openEditMeal(s, o, true, itemId)} onNewAlt={() => openEditMeal(s, null, true)}
            onDuplicate={() => apply(`Duplicar ${s.label}`, (d) => E.duplicateSlot(d, day.id, s.id).doc)} onRemove={() => removeMeal(s)} />
        ))}
        <button className="btn-primary w-full justify-center" onClick={openNewMeal} data-testid="adicionar-refeicao"><Plus size={16} /> Adicionar refeição</button>
      </div>
    </section>
  );

  // Jorge (11/12): "Meta × montado" e "Por refeição" abrem e fecham (lembra a escolha neste navegador)
  const [open, setOpen] = useState<{ meta: boolean; refeicao: boolean }>({ meta: true, refeicao: true });
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem("montagem-paineis") ?? "null"); if (v) setOpen((o) => ({ ...o, ...v })); } catch { /* ignora */ } }, []);
  const toggle = (k: "meta" | "refeicao") => setOpen((o) => { const n = { ...o, [k]: !o[k] }; try { localStorage.setItem("montagem-paineis", JSON.stringify(n)); } catch { /* ignora */ } return n; });

  const summaryPanel = (
    <section className="flex min-h-0 flex-col" aria-label="Resumo nutricional">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 lg:p-4">
        <div className="card p-4" data-testid="contagem">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-bold">Resumo de nutrientes</h2>
            <span className="truncate text-xs text-slate-500">{menuName(doc, day.id)}</span>
          </div>
          {simulating && <div className="mb-2 rounded-xl bg-amber-50 px-2 py-1 text-xs text-amber-800">Simulando substituição (não altera o plano)</div>}
          <div className="flex justify-center py-1"><MacroDonut totals={totals} size={150} stroke={20} /></div>
          <MacroRows totals={totals} weightKg={weightKg} />
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500" data-testid="peso-gkg">
            <label htmlFor="peso-gkg">g/kg calculado com</label>
            <NumberInput id="peso-gkg" className="input num h-7 w-16 px-2 py-0 text-right text-xs" value={weightKg ?? null} onValue={changeWeight} aria-label="Peso usado no g/kg (kg)" />
            <span>kg</span>
            {weightOverride !== null
              ? <button type="button" className="underline hover:text-navy-900" onClick={() => changeWeight(null)}>voltar ao {baseWeightKg ? `peso da ${p.targets ? "meta" : "avaliação"} (${E.fmt(baseWeightKg, 1)} kg)` : "padrão"}</button>
              : <span>({p.targets ? "peso da meta" : baseWeightKg ? "última avaliação" : "informe o peso"})</span>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn w-full px-2 text-[13px]" onClick={() => setSheet("graficos")} data-action="ver-graficos"><BarChart3 size={15} /> Gráficos</button>
            <button className="btn w-full px-2 text-[13px]" onClick={() => setSheet("distribuicao")} data-action="ver-distribuicao"><Table2 size={15} /> Distribuição</button>
          </div>
        </div>
        <div className="card p-4" data-testid="card-meta">
          <div className="flex items-baseline justify-between gap-2">
            <CollapseTitle open={open.meta} onToggle={() => toggle("meta")}>Meta × montado</CollapseTitle>
            {p.targets ? <a className="text-[11px] text-slate-500 underline" href={`/pacientes/${p.patient.id}?aba=metas`}>alterar meta</a> : null}
          </div>
          {open.meta && <div className="mt-1">
          {p.targets
            ? <p className="mb-1 text-[11px] text-slate-500">Meta {p.targetInfo?.method === "manual" ? "manual" : "por fórmula"} · peso de referência {E.fmt(p.targets.referenceWeightKg, 1)} kg{p.targetInfo?.weightDate ? ` (${new Date(p.targetInfo.weightDate + "T12:00").toLocaleDateString("pt-BR")})` : ""}</p>
            : <p className="mb-1 text-xs text-warn">Sem meta definida. <a className="underline" href={`/pacientes/${p.patient.id}?aba=metas`}>Definir meta</a></p>}
          <EnergyBar kcal={totals.energy_kcal.value} target={p.targets?.energyKcal ?? null} />
          <NutritionSummary totals={totals} targets={p.targets} weightKg={p.weightKg} compact />
          </div>}
        </div>
        <div className="card p-4" data-testid="card-por-refeicao">
          <CollapseTitle open={open.refeicao} onToggle={() => toggle("refeicao")}>Por refeição</CollapseTitle>
          {open.refeicao && <div className="mt-1.5"><PerMealBars slots={slots} simulate={simulate} totals={totals} withTestIds /></div>}
        </div>
        <p className="px-1 text-[11px] text-slate-500">
          kcal pela tabela: <b>{E.fmt(totals.energy_kcal.value)}</b> · por 4/4/9 dos macros: <b>{E.fmt(E.atwaterKcal(totals))}</b>
          {totals.energy_kcal.value !== null && Math.abs(E.atwaterKcal(totals) - totals.energy_kcal.value) > 20 && <span className="text-warn"> (diferença de {E.fmt(Math.abs(E.atwaterKcal(totals) - totals.energy_kcal.value))} kcal entre os métodos)</span>}
        </p>
      </div>
    </section>
  );

  return (
    <div className="flex h-[calc(100vh-0px)] flex-col">
      {dialog}
      {/* Barra superior */}
      <header className="no-print flex flex-wrap items-center gap-2 border-b border-navy-900/10 bg-white/55 px-3 py-2 backdrop-blur-xl">
        <a href={`/pacientes/${p.patient.id}?aba=planos`} className="text-sm text-slate-500 hover:underline">← {p.patient.fullName}</a>
        <input className="input w-auto min-w-40 max-w-72 border-transparent bg-transparent py-1 text-sm font-semibold shadow-none hover:border-slate-200" value={planName} aria-label="Nome do plano"
          onChange={(e) => setPlanName(e.target.value)} onBlur={(e) => renamePlan(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span className={`chip ${save === "salvo" ? "bg-green-50 text-ok" : save === "conflito" || save === "erro" ? "bg-red-50 text-over" : ""}`} data-testid="save-state" data-state={save} suppressHydrationWarning>
          {save === "salvo" ? `Alterações guardadas ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : save === "salvando" ? "Salvando…" : save === "pendente" ? "Alterações pendentes" : save === "conflito" ? "Alterado em outra janela — recarregue" : save === "offline" ? "Sem conexão: cópia local guardada" : "Erro ao salvar: cópia local guardada"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button className="btn" onClick={undo} disabled={!hist.past.length} title={hist.labels.at(-1)}>↶ Desfazer{hist.labels.length ? `: ${hist.labels.at(-1)}` : ""}</button>
          <button className="btn" onClick={openPdf} title="Abre o PDF do plano como está agora, sem salvar para o paciente" data-action="ver-pdf"><FileText size={15} /> Ver PDF</button>
          <button className="btn-primary" onClick={startPublish} title="Salva esta versão e libera no app do paciente" data-action="salvar-plano"><Check size={16} /> Salvar</button>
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
        <div className="border-b border-brand-200 bg-brand-50 px-3 py-2 text-sm" role="dialog" aria-label="Salvar plano">
          <div className="font-semibold">Salvar o plano e liberar para {p.patient.fullName}?</div>
          {publishing.issues.length ? <ul className="my-1 list-disc pl-5 text-amber-800">{publishing.issues.map((i) => <li key={i}>{i}</li>)}</ul> : <p className="text-slate-600">Nenhuma pendência encontrada.</p>}
          <label className="my-1 flex items-center gap-2 text-xs font-semibold text-slate-600">Vale a partir de <input type="date" className="input w-auto py-1" aria-label="Vale a partir de" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /> <span className="font-normal">(entra na consulta deste dia)</span></label>
          <p className="text-xs text-slate-600">O paciente verá exatamente estas quantidades no app e no PDF. Alterações futuras na biblioteca não mudam esta versão.{versions[0] ? ` Última versão salva: ${versions[0].versionNumber}.` : ""}</p>
          <div className="mt-1 flex gap-2"><button className="btn-primary" onClick={confirmPublish}>Confirmar e salvar</button><button className="btn" onClick={() => setPublishing(null)}>Cancelar</button></div>
        </div>
      )}
      {menuBar}
      {/* Abas no celular/tablet */}
      <div className="no-print flex justify-center border-b border-navy-900/10 bg-white/55 p-2 backdrop-blur-xl lg:hidden"><div className="segmented w-full">
        {(["dia", "resumo"] as const).map((t) => <button key={t} className={`flex-1 ${mobileTab === t ? "tab-active" : "tab"}`} onClick={() => setMobileTab(t)}>{t === "dia" ? "Refeições" : "Resumo"}</button>)}
      </div></div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(480px,2fr)_minmax(350px,1fr)]">
        <div className={`min-h-0 ${mobileTab === "dia" ? "flex" : "hidden"} flex-col lg:flex`}>{dayPanel}</div>
        <div className={`min-h-0 border-l border-navy-900/10 bg-white/30 ${mobileTab === "resumo" ? "flex" : "hidden"} flex-col lg:flex`}>{summaryPanel}</div>
      </div>
      {/* Totais sempre visíveis no celular */}
      <div className="no-print sticky bottom-0 border-t border-navy-900/10 bg-white/55 px-3 py-1.5 backdrop-blur-xl lg:hidden" onClick={() => setMobileTab("resumo")}>
        <MacroLine t={totals} />
        {p.targets && <div className="text-[11px] text-slate-500">Meta {E.fmt(p.targets.energyKcal)} kcal · {E.fmtSigned((totals.energy_kcal.value ?? 0) - p.targets.energyKcal)} kcal</div>}
      </div>
      {sheet === "graficos" && (
        <Sheet wide title={`Nutrientes em gráfico — ${menuName(doc, day.id)}`} onClose={() => setSheet(null)} testId="janela-graficos">
          <div className="grid items-center gap-4 rounded-2xl bg-white/60 p-4 sm:grid-cols-[auto_1fr]">
            <MacroDonut totals={totals} size={190} stroke={26} />
            <div><Legend /><div className="mt-2"><MacroRows totals={totals} weightKg={weightKg} targets={p.targets} /></div></div>
          </div>
          <div className="rounded-2xl bg-white/60 p-4" data-testid="graficos-distribuicao">
            <h3 className="mb-2 text-sm font-bold">Distribuição energética das refeições</h3>
            <MealBarChart day={day} simulate={simulate} />
          </div>
          <div className="rounded-2xl bg-white/60 p-4" data-testid="graficos-por-refeicao">
            <h3 className="mb-2 text-sm font-bold">Por refeição</h3>
            <PerMealBars slots={slots} simulate={simulate} totals={totals} columns />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold">Todos os nutrientes do dia</h3>
            <OtherNutrients totals={totals} />
          </div>
        </Sheet>
      )}
      {sheet === "distribuicao" && (
        <Sheet wide title={`Distribuição das refeições — ${menuName(doc, day.id)}`} onClose={() => setSheet(null)} testId="janela-distribuicao">
          <DistributionTable day={day} simulate={simulate} totals={totals} targets={p.targets} weightKg={weightKg}
            onEdit={(s) => { setSheet(null); openEditMeal(s); }} onDelete={(s) => removeMeal(s)} />
          <p className="text-[11px] text-slate-500">Percentuais de cada refeição em relação ao total do dia. Na linha Total, o percentual é a participação de cada macronutriente nas calorias (4/4/9).</p>
        </Sheet>
      )}
      {mealModal && <PlanMealModal initial={mealModal.draft} editing={!!mealModal.slotId && !(mealModal.alt && !mealModal.optionId)} alt={mealModal.alt} openItemId={mealModal.itemId} templates={templates} onClose={() => setMealModal(null)} onSave={saveMeal}
        onTemplateSaved={(t) => setTemplates((ts) => [...ts, t])} />}
      {toast && <div className="fixed bottom-16 left-1/2 z-[95] -translate-x-1/2 rounded-full bg-navy-900 px-4 py-2 text-sm text-white shadow-lg lg:bottom-6" role="status">{toast}</div>}
    </div>
  );
}

/** Barra de energia: montado × meta, com falta/excede. */
function EnergyBar({ kcal, target }: { kcal: number | null; target: number | null }) {
  if (target === null || kcal === null) return null;
  const pctv = (kcal / target) * 100;
  const d = kcal - target;
  const ok = Math.abs(d) <= 50;
  return (
    <div className="my-2" data-testid="barra-energia">
      <div className="num flex justify-between text-xs"><span className="font-semibold">{E.fmt(kcal)} de {E.fmt(target)} kcal</span><span className={`font-semibold ${ok ? "text-ok" : d > 0 ? "text-over" : "text-warn"}`}>{ok ? "na meta" : `${E.fmtSigned(d)} kcal ${d > 0 ? "excede" : "falta"}`}</span></div>
      <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-navy-900/[0.07]">
        <div className={`h-full rounded-full ${ok ? "bg-brand-500" : d > 0 ? "bg-over" : "bg-amber-400"}`} style={{ width: `${Math.min(100, pctv)}%` }} />
      </div>
    </div>
  );
}

function MealCard({ s, dayId, apply, simulateId, setSimulate, restrictions, onSaveToLibrary, onEdit, onEditAlt, onNewAlt, onDuplicate, onRemove }: {
  s: MealSlot; dayId: string;
  apply: (label: string, fn: (d: PlanDocument) => PlanDocument) => void;
  simulateId?: string; setSimulate: (id: string | null) => void; restrictions: PatientRestrictions; onSaveToLibrary: (o: MealOption) => void;
  onEdit: (itemId?: string) => void; onEditAlt: (o: MealOption, itemId?: string) => void; onNewAlt: () => void; onDuplicate: () => void; onRemove: () => void;
}) {
  const ref = E.referenceOption(s);
  const flags = E.checkSlot(s, restrictions).flags;
  const alts = s.options.filter((o) => o.id !== ref?.id);
  return (
    <article className="card overflow-hidden" data-testid="slot" data-slot={s.label}>
      <header className="flex flex-wrap items-center gap-2 border-b border-navy-900/[0.06] px-4 py-2.5">
        {s.time ? <span className="num rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-bold text-white">{s.time}</span>
          : <span className="rounded-full bg-navy-900/10 px-2.5 py-0.5 text-xs font-semibold text-slate-600">sem horário</span>}
        <h3 className="text-[15px] font-bold">{s.label}</h3>
        {ref && <MacroChips t={E.computeOption(ref)} />}
        <div className="ml-auto flex flex-wrap gap-0.5">
          <button className="btn-ghost bg-brand-50" onClick={() => onEdit()} data-action="editar-refeicao"><Pencil size={13} /> Editar</button>
          <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" title="Duplicar refeição" aria-label={`Duplicar ${s.label}`} onClick={onDuplicate}><Copy size={15} /></button>
          <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" title="Excluir refeição" aria-label={`Excluir ${s.label}`} onClick={onRemove}><Trash2 size={15} /></button>
        </div>
      </header>
      {!ref && <button className="block w-full px-4 py-4 text-left text-sm text-slate-400 hover:bg-brand-50/40" onClick={() => onEdit()}>Refeição vazia. Clique para montar com a sua biblioteca (refeições e receitas) ou alimento por alimento.</button>}
      {ref && <div data-testid="option" data-option={ref.name} data-reference="1"><OptionItems o={ref} s={s} dayId={dayId} apply={apply} isRef simulated={false} onEdit={onEdit} /></div>}
      {s.notes && <div className="whitespace-pre-line px-4 pb-2 text-xs text-slate-600"><b>Observação:</b> {s.notes}</div>}
      {ref && (
        <div className="flex flex-wrap items-center gap-1 border-t border-navy-900/[0.05] px-3 py-1.5">
          <button className="btn-ghost" onClick={onNewAlt} data-action="nova-substituicao"><Plus size={13} /> Opção de substituição</button>
          <button className="btn-ghost" onClick={() => onSaveToLibrary(ref)}><Save size={13} /> Salvar como modelo</button>
        </div>
      )}
      {alts.map((o) => {
        const simulated = simulateId === o.id;
        return (
          <div key={o.id} className="border-t border-dashed border-navy-900/10 bg-slate-50/60" data-testid="option" data-option={o.name} data-reference="0">
            <div className="flex flex-wrap items-center gap-2 px-4 pt-2">
              <span className="chip bg-amber-100 text-amber-800">{simulated ? "Simulando" : "Substituição (não soma)"}</span>
              <span className="text-sm font-medium">{o.name}</span>
              <MacroChips t={E.computeOption(o)} />
              <div className="ml-auto flex flex-wrap gap-0.5">
                <button className="btn-ghost" onClick={() => setSimulate(simulated ? null : o.id)}>{simulated ? "Parar simulação" : "Simular no total"}</button>
                <button className="btn-ghost" onClick={() => { setSimulate(null); apply(`Tornar ${o.name} principal`, (d) => E.setReferenceOption(d, dayId, s.id, o.id)); }}>Tornar principal</button>
                <button className="btn-ghost" onClick={() => onEditAlt(o)}><Pencil size={12} /> Editar</button>
                <button className="btn-ghost text-red-700 hover:bg-red-50" onClick={() => apply(`Remover ${o.name}`, (d) => E.removeOption(d, dayId, s.id, o.id))}>Remover</button>
              </div>
            </div>
            <OptionItems o={o} s={s} dayId={dayId} apply={apply} isRef={false} simulated={simulated} onEdit={(itemId) => onEditAlt(o, itemId)} />
          </div>
        );
      })}
      {flags.length > 0 && <div className="border-t border-red-100 bg-red-50 px-4 py-1.5 text-[11px] text-red-800">{flags.map((f, i) => <div key={i}>⚠ {f.reason}{f.optionName ? ` (${f.optionName})` : ""}</div>)}</div>}
    </article>
  );
}

function MacroChips({ t }: { t: E.Totals }) {
  return (
    <span className="num flex flex-wrap gap-1 text-[11px] font-semibold">
      <span className="rounded-full bg-navy-900/[0.06] px-2 py-0.5 text-navy-900">{E.fmt(t.energy_kcal.value)} kcal</span>
      <span className="rounded-full bg-navy-900/[0.04] px-2 py-0.5 text-slate-600"><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-ptn align-middle" />P {E.fmt(t.protein_g.value, 1)}</span>
      <span className="rounded-full bg-navy-900/[0.04] px-2 py-0.5 text-slate-600"><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-cho align-middle" />C {E.fmt(t.carbohydrate_g.value, 1)}</span>
      <span className="rounded-full bg-navy-900/[0.04] px-2 py-0.5 text-slate-600"><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-lip align-middle" />L {E.fmt(t.lipids_g.value, 1)}</span>
    </span>
  );
}

/** Alimentos de uma opção: texto para o paciente, quantidade editável (ajuste rápido) e kcal. */
function OptionItems({ o, s, dayId, apply, isRef, onEdit }: { o: MealOption; s: MealSlot; dayId: string; apply: (label: string, fn: (d: PlanDocument) => PlanDocument) => void; isRef: boolean; simulated: boolean; onEdit: (itemId: string) => void }) {
  return (
    <div className="px-4 py-2" data-testid={isRef ? "option-items" : undefined}>
      {isRef && (o.origin || o.name !== s.label) && <div className="mb-1 text-[11px] text-slate-400">{o.name}{o.origin ? ` · da biblioteca v${o.origin.versionNumber}${o.modified ? " · ajustada para este paciente" : ""}` : ""}</div>}
      <table className="w-full text-sm">
        <tbody>
          {o.items.map((i) => {
            const r = E.computeItem(i);
            const txt = E.itemText(i);
            return (
              <Fragment key={i.id}>
                <tr className="group border-b border-navy-900/[0.04] last:border-0" data-testid="plan-item" data-food={i.food.name}>
                  <td className="cursor-pointer py-1 pr-2 hover:text-brand-800" onClick={() => onEdit(i.id)} title="Clique para editar este alimento">
                    <span className="whitespace-pre-line">{txt.text}</span>
                    {i.note && <span className="block text-[11px] text-slate-400">base do cálculo: {i.food.name}</span>}
                  </td>
                  <td className="w-20 py-1">
                    <input className="input num px-2 py-0.5 text-right text-xs" inputMode="decimal" key={`${i.id}-${i.quantity}`} defaultValue={numToInput(i.quantity)} aria-label={`Quantidade de ${i.food.name} em ${o.name}`}
                      onBlur={(e) => { const q = parseNum(e.target.value) ?? 0; if (q > 0 && q !== i.quantity) apply(`${i.food.name.split(",")[0]} ${i.quantity}→${q}`, (d) => E.setItemQuantity(d, dayId, s.id, o.id, i.id, q)); }}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                  </td>
                  <td className="w-24 py-1 pl-1.5 text-[11px] text-slate-500">{i.unit === "g" || i.unit === "ml" ? i.unit : `${i.measure?.label ?? i.unit}`}{r.grams !== null && i.unit !== "g" ? ` (${E.fmt(r.grams)} g)` : ""}</td>
                  <td className="num w-16 py-1 text-right text-[11px] text-slate-500">{E.fmt(r.totals.energy_kcal.value)} kcal</td>
                  <td className="w-7 py-1 text-right opacity-50 group-hover:opacity-100">
                    <button className="rounded-full p-1 text-red-600 hover:bg-red-50" title="Remover" aria-label={`Remover ${i.food.name}`} onClick={() => apply(`Remover ${i.food.name.split(",")[0]}`, (d) => E.removeItem(d, dayId, s.id, o.id, i.id))}><Trash2 size={13} /></button>
                  </td>
                </tr>
              </Fragment>
            );
          })}
          {!o.items.length && <tr><td className="py-1 text-sm text-slate-400">Sem alimentos.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Distribuição por refeição: calorias e, igual, carboidrato, proteína e gordura. */
const PER_MEAL = [
  { key: "energy_kcal", label: "Calorias", color: "#E4572E" }, // laranja-avermelhado (Jorge, 11/12)
  { key: "carbohydrate_g", label: "Carboidrato", color: "var(--color-cho)" },
  { key: "protein_g", label: "Proteína", color: "var(--color-ptn)" },
  { key: "lipids_g", label: "Gordura", color: "var(--color-lip)" },
] as const;

/** Barras "Por refeição" (calorias, CHO, PTN e LIP de cada refeição e a % do dia). Usada no painel e na janela Gráficos. */
function PerMealBars({ slots, simulate, totals, withTestIds, columns }: { slots: MealSlot[]; simulate: Record<string, string>; totals: E.Totals; withTestIds?: boolean; columns?: boolean }) {
  return (
    <div className={columns ? "grid gap-4 sm:grid-cols-2" : "space-y-3"}>
      {PER_MEAL.map((g) => {
        const day = totals[g.key].value ?? 0;
        return (
          <div key={g.key} data-testid={withTestIds ? `por-refeicao-${g.key}` : undefined}>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><i className="inline-block h-2 w-2 rounded-full" style={{ background: g.color }} aria-hidden />{g.label}</div>
            <div className="space-y-1.5">
              {slots.map((s) => {
                const t = E.computeSlot(s, simulate[s.id]);
                const v = t[g.key].value ?? 0;
                const share = day ? (v / day) * 100 : 0;
                return (
                  <div key={s.id} data-testid={withTestIds && g.key === "energy_kcal" ? "slot-total" : undefined} data-slot={s.label}>
                    <div className="flex justify-between gap-2 text-xs"><span className="truncate font-medium">{s.time && <span className="num text-slate-500">{s.time}</span>} {s.label}</span><span className="num shrink-0 font-semibold">{g.key === "energy_kcal" ? `${E.fmt(v)} kcal` : `${E.fmt(v, 1)} g`} <span className="font-normal text-slate-400">({E.fmt(share, 0)}%)</span></span></div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-navy-900/[0.06]"><div className="h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, background: g.color }} /></div>
                  </div>
                );
              })}
              {!slots.length && <p className="text-xs text-slate-400">Nenhuma refeição ainda.</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CollapseTitle({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="flex items-center gap-1 text-[13px] font-bold uppercase tracking-wide text-slate-500 hover:text-navy-900" aria-expanded={open} onClick={onToggle}>
      <ChevronDown size={15} className={`transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />{children}
    </button>
  );
}
