"use client";
/**
 * Gráficos e tabelas da montagem da dieta: rosca de PTN/CHO/LIP, barras por refeição e a tabela de
 * distribuição das refeições. Cores das macros = --color-ptn / --color-cho / --color-lip (identidade da Porção).
 */
import { Fragment, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { ATWATER, computeItem, computeSlot, fmt, NUTRIENT_GROUPS, NUTRIENT_KEYS, NUTRIENTS, referenceOption, slotHeading, sortSlots, type DayPlan, type MealSlot, type ResolvedTargets, type Totals } from "@porcao/core";

export const MACROS = [
  { key: "protein_g", short: "PTN", label: "Proteínas", color: "var(--color-ptn)", text: "text-ptn" },
  { key: "carbohydrate_g", short: "CHO", label: "Carboidratos", color: "var(--color-cho)", text: "text-cho" },
  { key: "lipids_g", short: "LIP", label: "Lipídios", color: "var(--color-lip)", text: "text-lip" },
] as const;

const kcalOf = (t: Totals, k: (typeof MACROS)[number]["key"]) => (t[k].value ?? 0) * ATWATER[k];
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
export const slotGrams = (s: MealSlot, chosen?: string) => {
  const o = s.options.find((x) => x.id === chosen) ?? referenceOption(s);
  return (o?.items ?? []).reduce((acc, i) => acc + (computeItem(i).grams ?? 0), 0);
};
const slotTitle = (s: MealSlot) => slotHeading(s);

/** Rosca: participação de cada macro nas kcal (4/4/9). Centro = kcal totais da tabela. */
export function MacroDonut({ totals, size = 132, stroke = 18 }: { totals: Totals; size?: number; stroke?: number }) {
  const parts = MACROS.map((m) => ({ ...m, kcal: kcalOf(totals, m.key) }));
  const sum = parts.reduce((a, p) => a + p.kcal, 0);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const gap = sum > 0 ? 2 : 0; // 2px de respiro entre os segmentos
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Distribuição de macronutrientes: ${parts.map((p) => `${p.short} ${fmt(pct(p.kcal, sum), 0)}%`).join(", ")}`} data-testid="rosca-macros">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(27,28,56,0.07)" strokeWidth={stroke} />
      {sum > 0 && parts.map((p) => {
        const len = (p.kcal / sum) * c;
        const el = len > gap ? (
          <circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke}
            strokeDasharray={`${len - gap} ${c - len + gap}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <title>{`${p.label}: ${fmt(p.kcal)} kcal (${fmt(pct(p.kcal, sum), 0)}%)`}</title>
          </circle>
        ) : null;
        off += len;
        return el;
      })}
      {/* número e "kcal" juntos, centralizados no meio da rosca */}
      <text x={size / 2} y={size / 2 - 6} textAnchor="middle" dominantBaseline="central" className="num fill-navy-900 text-[20px] font-bold">{fmt(totals.energy_kcal.value)}</text>
      <text x={size / 2} y={size / 2 + 11} textAnchor="middle" dominantBaseline="central" className="fill-slate-500 text-[11px] font-semibold">kcal</text>
    </svg>
  );
}

/** Linhas PTN/CHO/LIP: g/kg · gramas · % das kcal. */
export function MacroRows({ totals, weightKg, targets }: { totals: Totals; weightKg: number | null; targets?: ResolvedTargets | null }) {
  const sum = MACROS.reduce((a, m) => a + kcalOf(totals, m.key), 0);
  return (
    <table className="num w-full whitespace-nowrap text-sm" data-testid="macros-linhas">
      <tbody>
        {MACROS.map((m) => {
          const g = totals[m.key].value;
          const meta = targets?.macros[m.key]?.gPerDay ?? null;
          return (
            <tr key={m.key} className="border-b border-navy-900/[0.05] last:border-0" data-macro={m.key}>
              <td className="py-1.5"><span className="flex items-center gap-1.5 font-bold"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} aria-hidden />{m.short}</span></td>
              <td className="py-1.5 text-right text-slate-600">{weightKg && g !== null ? `${fmt(g / weightKg, 2)} g/kg` : "—"}</td>
              <td className="py-1.5 text-right font-semibold">{g === null ? "—" : `${fmt(g, 1)} g`}{!totals[m.key].complete && <span className="text-warn" title="Total parcial: algum alimento não tem esse valor">*</span>}</td>
              <td className="w-14 py-1.5 text-right text-slate-500">{fmt(pct(kcalOf(totals, m.key), sum), 0)}%</td>
              {targets !== undefined && <td className="w-20 py-1.5 text-right text-[11px] text-slate-500">{meta === null ? "" : `meta ${fmt(meta, 0)} g`}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Barras por refeição: kcal de cada macro (lado a lado) ou empilhadas ("Agrupar macronutrientes"). */
export function MealBarChart({ day, simulate }: { day: DayPlan; simulate: Record<string, string> }) {
  const [stacked, setStacked] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const slots = sortSlots(day.slots);
  const data = slots.map((s) => { const t = computeSlot(s, simulate[s.id]); return { s, t, vals: MACROS.map((m) => kcalOf(t, m.key)) }; });
  const max = Math.max(1, ...data.map((d) => (stacked ? d.vals.reduce((a, b) => a + b, 0) : Math.max(...d.vals))));
  const nice = niceMax(max);
  const H = 220, padL = 40, padB = 46, padT = 8;
  const colW = Math.max(64, Math.min(130, 780 / Math.max(1, slots.length)));
  const W = padL + colW * slots.length + 8;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice);
  return (
    <div data-testid="grafico-refeicoes">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <div className="segmented">
          <button type="button" className={!stacked ? "tab-active" : "tab"} onClick={() => setStacked(false)}>Lado a lado</button>
          <button type="button" className={stacked ? "tab-active" : "tab"} onClick={() => setStacked(true)}>Agrupar macronutrientes</button>
        </div>
      </div>
      {!slots.length ? <p className="py-6 text-center text-sm text-slate-500">Nenhuma refeição ainda.</p> : (
        <div className="relative overflow-x-auto">
          <svg width={W} height={H} className="block" role="img" aria-label="Calorias de cada macronutriente por refeição">
            {ticks.map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(27,28,56,0.08)" /><text x={padL - 6} y={y(t) + 3} textAnchor="end" className="num fill-slate-400 text-[10px]">{fmt(t)}</text></g>)}
            {data.map((d, i) => {
              const x0 = padL + i * colW;
              const bw = stacked ? Math.min(34, colW * 0.4) : Math.min(22, (colW - 18) / 3);
              let acc = 0;
              return (
                <g key={d.s.id} onMouseEnter={() => setHover(d.s.id)} onMouseLeave={() => setHover(null)}>
                  <rect x={x0} y={padT} width={colW} height={H - padT - padB} fill={hover === d.s.id ? "rgba(70,157,83,0.06)" : "transparent"} />
                  {d.vals.map((v, k) => {
                    const h = (H - padT - padB) * (v / nice);
                    if (h <= 0) return null;
                    if (stacked) {
                      const top = y(acc + v);
                      acc += v;
                      return <rect key={k} x={x0 + (colW - bw) / 2} y={top + 1} width={bw} height={Math.max(0, h - 2)} rx={k === 2 || d.vals.slice(k + 1).every((z) => z === 0) ? 4 : 0} fill={MACROS[k].color} />;
                    }
                    const bx = x0 + (colW - (bw * 3 + 4)) / 2 + k * (bw + 2);
                    return <rect key={k} x={bx} y={y(v)} width={bw} height={h} rx={4} fill={MACROS[k].color} />;
                  })}
                  <text x={x0 + colW / 2} y={H - padB + 15} textAnchor="middle" className="num fill-slate-500 text-[10px] font-semibold">{d.s.time || "s/ hora"}</text>
                  <text x={x0 + colW / 2} y={H - padB + 28} textAnchor="middle" className="fill-slate-600 text-[10px]">{d.s.label.length > 16 ? `${d.s.label.slice(0, 15)}…` : d.s.label}</text>
                </g>
              );
            })}
          </svg>
          {hover && (() => { const d = data.find((x) => x.s.id === hover)!; const i = data.indexOf(d); return (
            <div className="pointer-events-none absolute top-2 z-10 w-52 rounded-xl bg-navy-900/95 p-2.5 text-xs text-white shadow-lg" style={{ left: Math.min(padL + i * colW + colW * 0.6, W - 210) }}>
              <div className="mb-1 font-semibold">{slotTitle(d.s)}</div>
              {MACROS.map((m, k) => <div key={m.key} className="num flex justify-between gap-2"><span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: m.color, outline: "1px solid rgba(255,255,255,.5)" }} />{m.label}</span><span>{fmt(d.t[m.key].value, 1)} g · {fmt(d.vals[k])} kcal</span></div>)}
              <div className="num mt-1 border-t border-white/15 pt-1 font-semibold">{fmt(d.t.energy_kcal.value)} kcal</div>
            </div>
          ); })()}
        </div>
      )}
      <p className="mt-1 text-[11px] text-slate-500">Eixo: kcal vindas de cada macronutriente (4/4/9 kcal por grama).</p>
    </div>
  );
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function Legend() {
  return <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-600">{MACROS.map((m) => <span key={m.key} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</span>)}</div>;
}

/** Tabela de distribuição das refeições (macros, kcal e quantidade de cada refeição e a % do dia). */
export function DistributionTable({ day, simulate, totals, targets, weightKg, onEdit, onDelete }: {
  day: DayPlan; simulate: Record<string, string>; totals: Totals; targets: ResolvedTargets | null; weightKg: number | null;
  onEdit?: (s: MealSlot) => void; onDelete?: (s: MealSlot) => void;
}) {
  const slots = sortSlots(day.slots);
  const gramsTotal = slots.reduce((a, s) => a + slotGrams(s, simulate[s.id]), 0);
  const kcalMacros = MACROS.reduce((a, m) => a + kcalOf(totals, m.key), 0);
  const cell = (v: number | null, whole: number | null, unit: string, d = 2) => <>{v === null ? "—" : `${fmt(v, d)} ${unit}`} <span className="text-slate-400">({fmt(pct(v ?? 0, whole ?? 0), 0)}%)</span></>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-navy-900/[0.06] bg-white/70">
      <table className="num w-full min-w-[720px] text-sm" data-testid="tabela-distribuicao">
        <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <th className="px-3 py-2">Refeição</th>
          {MACROS.map((m) => <th key={m.key} className="px-2 py-2 text-right"><span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: m.color }} />{m.label}</span></th>)}
          <th className="px-2 py-2 text-right">Calorias</th><th className="px-2 py-2 text-right">Quantidade</th>{(onEdit || onDelete) && <th className="w-16" />}
        </tr></thead>
        <tbody>
          {slots.map((s, i) => {
            const t = computeSlot(s, simulate[s.id]);
            return (
              <tr key={s.id} className={`border-t border-navy-900/[0.06] ${i % 2 ? "" : "bg-navy-900/[0.02]"}`} data-testid="linha-distribuicao" data-slot={s.label}>
                <td className="px-3 py-2 font-medium">{slotTitle(s)}</td>
                {MACROS.map((m) => <td key={m.key} className="px-2 py-2 text-right">{cell(t[m.key].value, totals[m.key].value, "g")}</td>)}
                <td className="px-2 py-2 text-right">{cell(t.energy_kcal.value, totals.energy_kcal.value, "kcal", 0)}</td>
                <td className="px-2 py-2 text-right">{cell(slotGrams(s, simulate[s.id]), gramsTotal, "g", 1)}</td>
                {(onEdit || onDelete) && <td className="whitespace-nowrap px-1 py-1 text-right">
                  {onEdit && <button type="button" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${s.label}`} onClick={() => onEdit(s)}><Pencil size={14} /></button>}
                  {onDelete && <button type="button" className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Excluir ${s.label}`} onClick={() => onDelete(s)}><Trash2 size={14} /></button>}
                </td>}
              </tr>
            );
          })}
          {!slots.length && <tr><td colSpan={7} className="px-3 py-4 text-center text-slate-400">Nenhuma refeição ainda.</td></tr>}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-navy-900/10 bg-navy-900/[0.04] font-bold" data-testid="distribuicao-total">
            <td className="px-3 py-2">Total</td>
            {MACROS.map((m) => <td key={m.key} className="px-2 py-2 text-right">{fmt(totals[m.key].value, 2)} g <span className="font-medium text-slate-500">({fmt(pct(kcalOf(totals, m.key), kcalMacros), 0)}%)</span></td>)}
            <td className="px-2 py-2 text-right">{fmt(totals.energy_kcal.value)} kcal</td><td className="px-2 py-2 text-right">{fmt(gramsTotal, 1)} g</td>{(onEdit || onDelete) && <td />}
          </tr>
          <tr className="border-t border-navy-900/[0.06] text-slate-600">
            <td className="px-3 py-2">Meta</td>
            {MACROS.map((m) => { const g = targets?.macros[m.key]?.gPerDay; return <td key={m.key} className="px-2 py-2 text-right">{g == null ? "—" : `${fmt(g, 1)} g`}</td>; })}
            <td className="px-2 py-2 text-right">{targets ? `${fmt(targets.energyKcal)} kcal` : "—"}</td><td />{(onEdit || onDelete) && <td />}
          </tr>
          <tr className="border-t border-navy-900/[0.06] bg-navy-900/[0.04] font-semibold">
            <td className="px-3 py-2">g/kg de peso{weightKg ? <span className="font-normal text-slate-500"> ({fmt(weightKg, 1)} kg)</span> : ""}</td>
            {MACROS.map((m) => { const g = totals[m.key].value; return <td key={m.key} className="px-2 py-2 text-right">{weightKg && g !== null ? `${fmt(g / weightKg, 2)} g/kg` : "—"}</td>; })}
            <td className="px-2 py-2 text-right">{weightKg && totals.energy_kcal.value !== null ? <span className="font-normal text-slate-500">{fmt(totals.energy_kcal.value / weightKg, 1)} kcal/kg</span> : ""}</td><td />{(onEdit || onDelete) && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Demais nutrientes do dia (fibra, gorduras, minerais, vitaminas), agrupados. Só mostra o que tem valor. */
export function OtherNutrients({ totals }: { totals: Totals }) {
  const groups = (Object.keys(NUTRIENT_GROUPS) as (keyof typeof NUTRIENT_GROUPS)[]).filter((g) => g !== "macro");
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="outros-nutrientes">
      {groups.map((g) => {
        const keys = NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].group === g);
        return (
          <div key={g} className="rounded-2xl bg-white/60 p-3">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{NUTRIENT_GROUPS[g]}</div>
            <dl className="num grid grid-cols-[1fr_auto] gap-x-3 text-sm">
              {keys.map((k) => { const a = totals[k]; return (
                <Fragment key={k}><dt className="text-slate-600">{NUTRIENTS[k].label}</dt><dd className="text-right font-medium">{a.value === null ? <span className="text-slate-400">sem dado</span> : <>{fmt(a.value, a.value < 10 ? 1 : 0)} {NUTRIENTS[k].unit}{!a.complete && <span className="text-warn" title="Total parcial: algum alimento não tem esse valor">*</span>}</>}</dd></Fragment>
              ); })}
            </dl>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-500 sm:col-span-2">* total parcial: algum alimento da dieta não tem esse valor na tabela de origem.</p>
    </div>
  );
}
