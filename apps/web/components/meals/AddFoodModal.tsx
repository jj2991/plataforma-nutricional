"use client";
/**
 * "Adicionar alimento" (como no Dietbox): tabelas para buscar, alimento, medida, quantidade e
 * "Descrição para o paciente", onde o nutricionista escreve as opções ("… OU …").
 * Em modo edição dá para mudar medida, quantidade e descrição, ou trocar o alimento ("Trocar alimento").
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ListTree, Replace } from "lucide-react";
import { computeItem, defaultItemNote, fmt, FOOD_SOURCES, matchesQuery, recipeToFood, type FoodSnapshot, type MealItem, type RecipeDef, type Unit } from "@porcao/core";
import { api } from "@/lib/api-client";
import { NumberInput } from "@/components/NumberInput";
import { MyFoodForm } from "./MyFoodForm";
import { FoodComposition } from "./FoodComposition";
import type { FoodRow } from "@/components/FoodPicker";
import { Sheet } from "./Sheet";

const TABLES: [string, string][] = [["TACO", "TACO"], ["IBGE", "IBGE"], ["ROTULO", "Meus alimentos"], ["RECEITA", "Receitas"]];

const snapOf = (f: FoodRow): FoodSnapshot => ({ foodId: f.id, name: f.name, brand: f.brand, source: f.sourceCode as FoodSnapshot["source"], sourceRef: f.sourceRef, preparation: f.preparation, basisGrams: f.basisGrams, gramsPerMl: f.gramsPerMl, nutrients: f.nutrients, measures: f.measures });

export function AddFoodModal({ initial, onSave, onClose, level = 1 }: { initial?: MealItem; onSave: (item: MealItem, keepOpen: boolean) => void; onClose: () => void; level?: number }) {
  const [tables, setTables] = useState<string[]>(TABLES.map(([k]) => k));
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<FoodRow[]>([]);
  const [food, setFood] = useState<FoodSnapshot | null>(initial?.food ?? null);
  const [unitKey, setUnitKey] = useState<string>(initial ? (initial.unit === "g" || initial.unit === "ml" ? initial.unit : `m:${initial.measure?.label}`) : "g");
  const [qty, setQty] = useState<number | null>(initial?.quantity ?? 100);
  const [note, setNote] = useState(initial?.note ?? "");
  const [touched, setTouched] = useState(!!initial?.note);
  const [showLabel, setShowLabel] = useState(false);
  const [err, setErr] = useState("");
  /** Editando um item e trocando o alimento: volta a mostrar a busca, mantendo quantidade e descrição. */
  const [swapping, setSwapping] = useState(false);
  const [showComp, setShowComp] = useState(false);
  const searching = !initial || swapping;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    if (!searching || q.trim().length < 2) { setRows([]); return; }
    timer.current = setTimeout(async () => {
      const wantFoods = tables.some((t) => t !== "RECEITA");
      const [foods, recs] = await Promise.all([
        wantFoods ? api<FoodRow[]>(`/foods?q=${encodeURIComponent(q)}`).catch(() => []) : Promise.resolve([]),
        tables.includes("RECEITA") ? api<{ id: string; name: string; definition: RecipeDef }[]>("/recipes").catch(() => []) : Promise.resolve([]),
      ]);
      const rec = recs.filter((r) => matchesQuery(r.name, q)).map((r): FoodRow => {
        const f = recipeToFood(r.definition);
        return { id: `recipe:${r.id}`, name: r.name, brand: null, sourceCode: "RECEITA", sourceRef: null, preparation: f.preparation ?? null, groupName: "Receita", basisGrams: f.basisGrams, gramsPerMl: null, nutrients: f.nutrients, measures: f.measures ?? [] };
      });
      setRows([...rec, ...foods.filter((f) => tables.includes(f.sourceCode) || (f.sourceCode === "FATSECRET" && tables.includes("ROTULO")))]);
    }, 200);
  }, [q, tables, searching]);

  const unit: Unit = unitKey === "g" || unitKey === "ml" ? unitKey : food?.source === "ROTULO" ? "porcao" : "medida";
  const measure = unitKey.startsWith("m:") ? food?.measures?.find((m) => m.label === unitKey.slice(2)) ?? null : null;
  const draft: MealItem | null = food && qty && qty > 0 ? { id: initial?.id ?? "novo", food, quantity: qty, unit, measure, note: note || null } : null;
  const preview = useMemo(() => (draft ? computeItem(draft) : null), [draft?.food, draft?.quantity, draft?.unit, draft?.measure]); // eslint-disable-line react-hooks/exhaustive-deps

  // Descrição automática ("Batata inglesa cozida (50 g)") até o nutricionista escrever a dele.
  useEffect(() => { if (!touched && draft) setNote(defaultItemNote(draft)); }, [food, qty, unitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(f: FoodRow) {
    const s = snapOf(f);
    setFood(s); setErr(""); setRows([]);
    // Na troca, a descrição escrita pelo nutricionista fica; a automática acompanha o alimento novo.
    if (!(swapping && touched)) setTouched(false);
    if (f.sourceCode === "ROTULO" && f.measures[0]) { setUnitKey(`m:${f.measures[0].label}`); setQty(1); }
    else { setUnitKey("g"); if (!(swapping && (unitKey === "g" || unitKey === "ml") && qty)) setQty(100); }
  }

  async function save(keepOpen: boolean) {
    setErr("");
    if (!food) return setErr("Escolha um alimento.");
    if (!qty || qty <= 0) return setErr("Informe a quantidade.");
    if (unit !== "g" && unit !== "ml" && !measure) return setErr("Escolha a medida.");
    try {
      // Só guarda a descrição se o nutricionista escreveu algo diferente do texto automático:
      // assim, mudar a quantidade depois continua atualizando o que o paciente lê.
      const auto = draft ? defaultItemNote(draft) : "";
      const custom = note.trim() && note.trim() !== auto ? note.trim() : null;
      let item: MealItem;
      if (initial && food.foodId === initial.food.foodId) item = { ...initial, quantity: qty, unit, measure, note: custom };
      else if (initial) {
        const [fresh] = await api<MealItem[]>("/library/items", { body: { items: [{ foodId: food.foodId, quantity: qty, unit, measureLabel: measure?.label ?? null, note: custom }] } });
        item = { ...fresh, id: initial.id };
      } else [item] = await api<MealItem[]>("/library/items", { body: { items: [{ foodId: food.foodId, quantity: qty, unit, measureLabel: measure?.label ?? null, note: custom }] } });
      if (computeItem(item).error) throw new Error(computeItem(item).error);
      onSave(item, keepOpen);
      if (keepOpen) { setFood(null); setQ(""); setNote(""); setTouched(false); setQty(100); setUnitKey("g"); }
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <Sheet title={initial ? "Editar alimento" : "Adicionar alimento"} onClose={onClose} level={level} testId="adicionar-alimento" footer={<>
      {err && <span className="mr-auto text-sm font-medium text-over" role="alert">{err}</span>}
      <button className="btn" onClick={onClose}>Cancelar</button>
      {!initial && <button className="btn" onClick={() => save(true)}>Salvar e continuar</button>}
      <button className="btn-primary" onClick={() => save(false)}>Salvar</button>
    </>}>
      {swapping && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="trocando-alimento">
          <span>Trocando <b>{initial?.food.name}</b>. Escolha o novo alimento; quantidade e descrição ficam.</span>
          <button type="button" className="btn-ghost" onClick={() => { setSwapping(false); setFood(initial!.food); setUnitKey(initial!.unit === "g" || initial!.unit === "ml" ? initial!.unit : `m:${initial!.measure?.label}`); setQty(initial!.quantity); setQ(""); }}>Desfazer troca</button>
        </div>
      )}
      {searching && (
        <div>
          <span className="label">Tabelas alimentares</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {TABLES.map(([k, l]) => {
              const on = tables.includes(k);
              return <button key={k} type="button" aria-pressed={on} onClick={() => setTables(on ? tables.filter((x) => x !== k) : [...tables, k])}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${on ? "bg-navy-900 text-white" : "border border-slate-200 bg-white text-slate-500"}`}>{l}</button>;
            })}
            <button type="button" className="btn-ghost" onClick={() => setTables(TABLES.map(([k]) => k))}>Todas</button>
          </div>
        </div>
      )}

      {searching && (
        <div>
          <label className="label" htmlFor="af-busca">Lista de alimentos</label>
          <input id="af-busca" className="input" autoFocus placeholder="Digite ao menos 2 letras (ex.: batata cozida)" value={q} onChange={(e) => { setQ(e.target.value); setFood(null); }} />
          {!food && rows.length > 0 && (
            <ul className="mt-1 max-h-64 divide-y divide-navy-900/[0.06] overflow-auto rounded-xl border border-slate-200 bg-white" role="listbox" aria-label="Resultados">
              {rows.slice(0, 40).map((f) => (
                <li key={f.id}><button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left hover:bg-brand-50" onClick={() => choose(f)}>
                  <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{f.name}{f.brand ? ` — ${f.brand}` : ""}</span><span className="chip shrink-0 text-[10px]">{FOOD_SOURCES[f.sourceCode as keyof typeof FOOD_SOURCES]?.label ?? f.sourceCode}</span></div>
                </button></li>
              ))}
            </ul>
          )}
          {!food && q.trim().length >= 2 && rows.length === 0 && <p className="mt-1 text-xs text-slate-500">Nada encontrado nas tabelas marcadas.</p>}
          <button type="button" className="btn-ghost mt-1" onClick={() => setShowLabel((s) => !s)}>+ Alimento não encontrado? Cadastrar em Meus alimentos</button>
          {showLabel && <MyFoodForm level={level + 1} onSaved={(f) => { setShowLabel(false); choose(f); setQ(f.name); }} onClose={() => setShowLabel(false)} />}
        </div>
      )}

      {food && (
        <div className="space-y-3 rounded-2xl bg-white/70 p-3" data-testid="alimento-escolhido">
          <div className="flex items-start justify-between gap-2">
            <div className="text-sm font-semibold">{food.name}{food.brand ? ` — ${food.brand}` : ""} <span className="font-normal text-slate-500">· {FOOD_SOURCES[food.source]?.label ?? food.source}{food.sourceRef ? ` #${String(food.sourceRef).replace(/^\D+#?\s*/, "")}` : ""}</span></div>
            {initial && <button type="button" className="btn shrink-0" onClick={() => { setSwapping(true); setFood(null); setQ(""); setErr(""); }}><Replace size={14} /> Trocar alimento</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="af-medida">Detalhes do alimento</label>
              <select id="af-medida" className="input" value={unitKey} onChange={(e) => setUnitKey(e.target.value)}>
                <option value="g">Gramas</option>
                {food.gramsPerMl ? <option value="ml">Mililitro</option> : null}
                {(food.measures ?? []).map((m) => <option key={m.label} value={`m:${m.label}`}>{m.label} ({fmt(m.grams)} g)</option>)}
              </select></div>
            <div><label className="label" htmlFor="af-qtd">Quantidade</label><NumberInput id="af-qtd" value={qty} onValue={setQty} /></div>
          </div>
          {/* Jorge (14/12): kcal junto de PTN/CHO/LIP, atualizando ao mudar a quantidade; composição completa numa janela */}
          <div className="flex flex-wrap items-stretch gap-2" data-testid="previa-alimento">
            {([["Kcal", preview && !preview.error ? fmt(preview.totals.energy_kcal.value) : "—", "", "text-navy-900"],
              ["PTN", preview && !preview.error ? fmt(preview.totals.protein_g.value, 1) : "—", " g", "text-ptn"],
              ["CHO", preview && !preview.error ? fmt(preview.totals.carbohydrate_g.value, 1) : "—", " g", "text-cho"],
              ["LIP", preview && !preview.error ? fmt(preview.totals.lipids_g.value, 1) : "—", " g", "text-lip"]] as const).map(([l, v, u, c]) => (
              <div key={l} className="num min-w-[72px] flex-1 rounded-xl border border-navy-900/[0.06] bg-white px-2.5 py-1.5" data-macro={l}>
                <div className={`text-[10px] font-bold uppercase tracking-wide ${c}`}>{l}</div>
                <div className="text-[15px] font-bold text-navy-900">{v}{v !== "—" ? u : ""}</div>
              </div>
            ))}
            <button type="button" className="btn self-center" onClick={() => setShowComp(true)} data-action="composicao-completa"><ListTree size={14} /> Composição completa</button>
          </div>
          {preview && !preview.error && preview.grams !== null && unit !== "g" && <div className="num -mt-1 text-[11px] text-slate-500">= {fmt(preview.grams)} gramas</div>}
          <div>
            <label className="label" htmlFor="af-desc">Descrição para o paciente</label>
            <textarea id="af-desc" className="input" rows={3} value={note} onChange={(e) => { setNote(e.target.value); setTouched(true); }} placeholder="Ex.: Batata inglesa (50 g) OU Batata doce (30 g) OU Aipim (20 g)" />
            {showComp && <FoodComposition food={food} result={preview} level={level + 1} onClose={() => setShowComp(false)}
              quantityLabel={draft ? (unit === "g" ? `${fmt(qty ?? 0)} g` : unit === "ml" ? `${fmt(qty ?? 0)} ml` : `${fmt(preview?.grams ?? 0)} g`) : "—"} />}
            <p className="mt-1 text-[11px] text-slate-500">É o que aparece no plano do paciente. Escreva as opções de troca à vontade; a conta de macros usa o alimento e a quantidade acima.</p>
          </div>
        </div>
      )}
    </Sheet>
  );
}
