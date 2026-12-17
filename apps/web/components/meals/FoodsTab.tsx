"use client";
import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { FOOD_SOURCES, fmt, NUTRIENTS, type NutrientKey } from "@porcao/core";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import type { FoodRow } from "@/components/FoodPicker";
import { useConfirm } from "@/components/ConfirmDialog";
import { MyFoodForm } from "./MyFoodForm";

type Source = { code: string; name: string; status: string; importedCount: number; license: string | null; url: string | null };
const TABLE_CODES = ["TACO", "IBGE", "TBCA"];
const COLS = ["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g"] as const;
const val = (f: FoodRow, k: NutrientKey, per100 = true) => { const x = f.nutrients[k]; if (x === null || x === undefined) return "—"; if (typeof x === "object") return "Tr"; return fmt(per100 ? (x * 100) / f.basisGrams : x, k === "energy_kcal" ? 0 : 1); };

/** Meus materiais › Alimentos: Meus alimentos (cadastro próprio, primeiro — Jorge, 17/12) e Tabelas incorporadas (TACO, IBGE). */
export function FoodsTab() {
  const [view, setView] = useState<"tabelas" | "meus">("meus");
  return (
    <div className="space-y-3">
      <div className="segmented w-fit" role="tablist" aria-label="Grupos de alimentos">
        <button role="tab" aria-selected={view === "meus"} className={view === "meus" ? "tab-active" : "tab"} onClick={() => setView("meus")}>Meus alimentos</button>
        <button role="tab" aria-selected={view === "tabelas"} className={view === "tabelas" ? "tab-active" : "tab"} onClick={() => setView("tabelas")}>Tabelas incorporadas</button>
      </div>
      {view === "tabelas" ? <Tables /> : <MyFoods />}
    </div>
  );
}

function Tables() {
  const [sources, setSources] = useState<Source[]>([]);
  const [q, setQ] = useState(""); const [src, setSrc] = useState(""); const [nut, setNut] = useState(""); const [min, setMin] = useState("");
  const [rows, setRows] = useState<FoodRow[]>([]);
  const [eq, setEq] = useState<{ base: FoodRow; rows: FoodRow[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<Source[]>("/foods/sources").then((s) => setSources(s.filter((x) => TABLE_CODES.includes(x.code) && !/aguardando/i.test(x.status)))); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      if (q.length < 2 && !nut) return setRows([]);
      api<FoodRow[]>(`/foods?q=${encodeURIComponent(q)}&source=${src}${nut && min ? `&nutrient=${nut}&min=${parseNum(min) ?? ""}` : ""}`).then((r) => setRows(r.filter((f) => TABLE_CODES.includes(f.sourceCode))));
    }, 200);
    return () => clearTimeout(t);
  }, [q, src, nut, min]);
  return (
    <>
      <section className="card p-4">
        <h2 className="mb-2 text-sm font-semibold">Tabelas que já vêm no aplicativo</h2>
        <table className="w-full text-sm"><tbody>{sources.map((s) => (
          <tr key={s.code} className="border-t border-navy-900/[0.06]" data-testid="fonte" data-code={s.code}>
            <td className="py-1.5 pr-2 font-medium">{s.name}<div className="mt-0.5 text-[11px] font-normal text-slate-500 sm:hidden">{s.license}</div><span className={`chip mt-1 sm:hidden ${s.status.startsWith("dados reais") ? "bg-green-50 text-ok" : "bg-amber-50 text-warn"}`}>{s.status}</span></td>
            <td className="hidden align-top py-1.5 sm:table-cell sm:align-middle"><span className={`chip ${s.status.startsWith("dados reais") ? "bg-green-50 text-ok" : "bg-amber-50 text-warn"}`}>{s.status}</span></td>
            <td className="num whitespace-nowrap pl-2 text-right align-top py-1.5 sm:align-middle">{s.importedCount} itens</td>
            <td className="hidden pl-3 text-xs text-slate-500 sm:table-cell">{s.license}</td>
          </tr>
        ))}</tbody></table>
      </section>
      <section className="card space-y-2 p-4">
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-sm" placeholder="Buscar (sem acento, sinônimos, grupo)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar nas tabelas" />
          <select className="input w-auto" value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Tabela"><option value="">Todas as tabelas</option>{TABLE_CODES.filter((k) => k !== "TBCA").map((k) => <option key={k} value={k}>{FOOD_SOURCES[k as keyof typeof FOOD_SOURCES].label}</option>)}</select>
          <select className="input w-auto" value={nut} onChange={(e) => setNut(e.target.value)}><option value="">Filtrar por nutriente…</option>{(["protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g", "calcium_mg", "iron_mg", "vitamin_c_mg"] as const).map((k) => <option key={k} value={k}>{NUTRIENTS[k].label} ≥</option>)}</select>
          {nut && <input className="input w-24" inputMode="decimal" placeholder="por 100 g" value={min} onChange={(e) => setMin(e.target.value)} />}
        </div>
        <div className="-mx-1 overflow-x-auto px-1"><table className="num w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th>Alimento</th><th>Tabela</th><th className="text-right">kcal</th><th className="text-right text-ptn">PTN</th><th className="text-right text-cho">CHO</th><th className="text-right text-lip">LIP</th><th className="text-right">Fibra</th><th></th></tr></thead>
          <tbody>{rows.map((f) => (
            <FoodLine key={f.id} f={f} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)}
              extra={<button className="btn-ghost" onClick={async () => setEq({ base: f, rows: await api(`/foods/${f.id}/equivalents`) })}>Equivalentes</button>} />
          ))}</tbody>
        </table></div>
        <p className="text-[11px] text-slate-500">Valores por 100 g da parte comestível. Clique no alimento para ver vitaminas e minerais. “—” = valor não publicado; “Tr” = traço; 0 = zero.</p>
        {eq && <div className="rounded-2xl bg-white/50 p-2 text-sm"><b>Equivalentes em energia a {eq.base.name} (mesmo grupo, ±15% kcal):</b> {eq.rows.map((r) => r.name).join("; ") || "nenhum"}</div>}
      </section>
    </>
  );
}

function FoodLine({ f, open, onToggle, extra, perPortion }: { f: FoodRow; open: boolean; onToggle: () => void; extra?: React.ReactNode; perPortion?: boolean }) {
  const micro = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => NUTRIENTS[k].group !== "macro" && f.nutrients[k] !== null && f.nutrients[k] !== undefined);
  return (
    <>
      <tr className="border-t border-navy-900/[0.06]" data-testid="alimento-linha">
        <td className="cursor-pointer py-1" onClick={onToggle}>{f.name}{f.brand ? ` — ${f.brand}` : ""}<div className="text-[11px] text-slate-500">{f.groupName}{f.measures.length ? ` · ${f.measures.length} medidas caseiras` : ""}</div></td>
        {perPortion ? <td className="text-xs">{f.measures[0]?.label ?? "porção"} ({fmt(f.basisGrams)} g)</td> : <td className="text-xs">{FOOD_SOURCES[f.sourceCode as keyof typeof FOOD_SOURCES]?.label}{f.sourceRef ? ` #${f.sourceRef}` : ""}</td>}
        {COLS.map((k) => <td key={k} className={`text-right ${k === "protein_g" ? "text-ptn" : k === "carbohydrate_g" ? "text-cho" : k === "lipids_g" ? "text-lip" : ""}`}>{val(f, k, !perPortion)}</td>)}
        <td className="whitespace-nowrap text-right">{extra}</td>
      </tr>
      {open && (
        <tr><td colSpan={8} className="pb-2">
          <div className="flex flex-wrap gap-1 rounded-xl bg-white/60 p-2 text-[11px]">
            {micro.length ? micro.map((k) => <span key={k} className="chip">{NUTRIENTS[k].label}: {val(f, k, !perPortion)} {NUTRIENTS[k].unit}</span>) : <span className="text-slate-500">Sem micronutrientes publicados.</span>}
          </div>
        </td></tr>
      )}
    </>
  );
}

function MyFoods() {
  const [list, setList] = useState<FoodRow[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<FoodRow | "novo" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const load = () => api<FoodRow[]>("/foods/mine").then(setList);
  useEffect(() => { load(); }, []);
  const shown = (list ?? []).filter((f) => !q || `${f.name} ${f.brand ?? ""}`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").includes(q.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")));
  return (
    <section className="card space-y-2 p-4" data-testid="meus-alimentos">
      {dialog}
      {editing && <MyFoodForm food={editing === "novo" ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-sm" placeholder="Buscar em meus alimentos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar em meus alimentos" />
        <button className="btn-primary ml-auto" onClick={() => setEditing("novo")}><Plus size={16} />Novo alimento</button>
      </div>
      <p className="text-xs text-slate-500">Alimentos que você cadastra (por exemplo, a partir do rótulo). Ficam disponíveis ao montar refeições e dietas, na tabela “Meus alimentos”.</p>
      <table className="num w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th>Alimento</th><th>Porção</th><th className="text-right">kcal</th><th className="text-right text-ptn">PTN</th><th className="text-right text-cho">CHO</th><th className="text-right text-lip">LIP</th><th className="text-right">Fibra</th><th></th></tr></thead>
        <tbody>{shown.map((f) => (
          <FoodLine key={f.id} f={f} perPortion open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} extra={<>
            <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${f.name}`} onClick={() => setEditing(f)}><Pencil size={14} /></button>
            <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Excluir ${f.name}`} onClick={() => confirm({ title: `Excluir “${f.name}”?`, danger: true, confirmLabel: "Excluir", message: "O alimento sai de Meus alimentos. Refeições e dietas que já o usam guardam uma cópia e não mudam.", onConfirm: async () => { await api(`/foods/mine/${f.id}`, { method: "DELETE" }); load(); } })}><Trash2 size={14} /></button>
          </>} />
        ))}</tbody>
      </table>
      {list && !shown.length && <p className="text-sm text-slate-500">{list.length ? "Nenhum alimento com esse nome." : "Nenhum alimento cadastrado ainda. Clique em “Novo alimento”."}</p>}
      <p className="text-[11px] text-slate-500">Valores por porção cadastrada. Clique no alimento para ver os micronutrientes.</p>
    </section>
  );
}
