"use client";
import { useEffect, useState } from "react";
import { FOOD_SOURCES, fmt, NUTRIENTS, type NutrientKey } from "@porcao/core";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import type { FoodRow } from "@/components/FoodPicker";
import { LabelFoodForm } from "@/components/LabelFoodForm";

/** Alimentos › Alimentos: fontes, busca na TACO/TBCA/IBGE, cadastro pelo rótulo e equivalentes. */
export function FoodsTab() {
  const [sources, setSources] = useState<{ code: string; name: string; status: string; importedCount: number; license: string | null; url: string | null }[]>([]);
  const [q, setQ] = useState(""); const [src, setSrc] = useState(""); const [nut, setNut] = useState(""); const [min, setMin] = useState("");
  const [rows, setRows] = useState<FoodRow[]>([]);
  const [label, setLabel] = useState(false);
  const [eq, setEq] = useState<{ base: FoodRow; rows: FoodRow[] } | null>(null);
  useEffect(() => { api("/foods/sources").then(setSources); }, []);
  useEffect(() => {
    const t = setTimeout(() => { if (q.length < 2 && !nut) return setRows([]); api(`/foods?q=${encodeURIComponent(q)}&source=${src}${nut && min ? `&nutrient=${nut}&min=${parseNum(min) ?? ""}` : ""}`).then(setRows); }, 200);
    return () => clearTimeout(t);
  }, [q, src, nut, min]);
  const v = (f: FoodRow, k: NutrientKey) => { const x = f.nutrients[k]; if (x === null || x === undefined) return "—"; if (typeof x === "object") return "Tr"; return fmt((x * 100) / f.basisGrams, k === "energy_kcal" ? 0 : 1); };
  return (
    <div className="space-y-4">
      <section className="card p-4">
        <h2 className="mb-2 text-sm font-semibold">Fontes (ordem de prioridade na busca)</h2>
        <table className="w-full text-sm"><tbody>{sources.map((s) => (
          <tr key={s.code} className="border-t border-navy-900/[0.06]" data-testid="fonte" data-code={s.code}>
            <td className="py-1.5 font-medium">{s.name}</td>
            <td><span className={`chip ${s.status.startsWith("dados reais") || s.status === "disponível" ? "bg-green-50 text-ok" : "bg-amber-50 text-warn"}`}>{s.status}</span></td>
            <td className="num text-right">{s.importedCount} itens</td>
            <td className="pl-3 text-xs text-slate-500">{s.license}</td>
          </tr>
        ))}</tbody></table>
      </section>
      <section className="card space-y-2 p-4">
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-sm" placeholder="Buscar (sem acento, sinônimos, marca, grupo)" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input w-auto" value={src} onChange={(e) => setSrc(e.target.value)}><option value="">Todas as fontes</option>{Object.entries(FOOD_SOURCES).filter(([k]) => k !== "RECEITA").map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select>
          <select className="input w-auto" value={nut} onChange={(e) => setNut(e.target.value)}><option value="">Filtrar por nutriente…</option>{(["protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g", "calcium_mg", "iron_mg"] as const).map((k) => <option key={k} value={k}>{NUTRIENTS[k].label} ≥</option>)}</select>
          {nut && <input className="input w-24" inputMode="decimal" placeholder="por 100 g" value={min} onChange={(e) => setMin(e.target.value)} />}
          <button className="btn" onClick={() => setLabel((x) => !x)}>Cadastrar pelo rótulo</button>
        </div>
        {label && <div className="rounded-md border border-brand-200 bg-brand-50 p-3"><LabelFoodForm onSaved={(f) => { setLabel(false); setRows([f]); }} onCancel={() => setLabel(false)} /></div>}
        <table className="num w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th>Alimento</th><th>Fonte</th><th>Base</th><th className="text-right">kcal</th><th className="text-right">PTN</th><th className="text-right">CHO</th><th className="text-right">LIP</th><th className="text-right">Fibra</th><th></th></tr></thead>
          <tbody>{rows.map((f) => (
            <tr key={f.id} className="border-t border-navy-900/[0.06]">
              <td className="py-1">{f.name}{f.brand ? ` — ${f.brand}` : ""}<div className="text-[11px] text-slate-500">{f.groupName}{f.preparation ? ` · ${f.preparation}` : ""}{f.measures.length ? ` · ${f.measures.length} medidas caseiras` : ""}</div></td>
              <td className="text-xs">{FOOD_SOURCES[f.sourceCode as keyof typeof FOOD_SOURCES]?.label}{f.sourceRef ? ` #${f.sourceRef}` : ""}</td>
              <td className="text-xs">100 g</td>
              {(["energy_kcal", "protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g"] as const).map((k) => <td key={k} className="text-right">{v(f, k)}</td>)}
              <td><button className="btn-ghost" onClick={async () => setEq({ base: f, rows: await api(`/foods/${f.id}/equivalents`) })}>Equivalentes</button></td>
            </tr>
          ))}</tbody>
        </table>
        <p className="text-[11px] text-slate-500">Valores por 100 g da porção comestível. “—” = valor não publicado (desconhecido); “Tr” = traço; 0 = zero.</p>
        {eq && <div className="rounded-2xl bg-white/50 p-2 text-sm"><b>Equivalentes em energia a {eq.base.name} (mesmo grupo, ±15% kcal):</b> {eq.rows.map((r) => r.name).join("; ") || "nenhum"}</div>}
      </section>
    </div>
  );
}
