"use client";
import { compare, fmt, fmtSigned, MACRO_MODE_LABEL, NUTRIENTS, type ResolvedTargets, type Totals } from "@porcao/core";

/** Mini-linha "kcal · P · C · L" usada em cartões. */
export function MacroLine({ t, className = "" }: { t: Totals; className?: string }) {
  const inc = (k: keyof Totals) => (t[k].complete ? "" : "*");
  return (
    <div className={`num flex flex-wrap gap-x-3 text-xs text-slate-600 ${className}`}>
      <span><b className="text-slate-900">{fmt(t.energy_kcal.value)}</b> kcal{inc("energy_kcal")}</span>
      <span>P <b className="text-slate-900">{fmt(t.protein_g.value, 1)}</b> g{inc("protein_g")}</span>
      <span>C <b className="text-slate-900">{fmt(t.carbohydrate_g.value, 1)}</b> g{inc("carbohydrate_g")}</span>
      <span>L <b className="text-slate-900">{fmt(t.lipids_g.value, 1)}</b> g{inc("lipids_g")}</span>
    </div>
  );
}

function deltaClass(d: number | null, tol: number) {
  if (d === null) return "text-slate-400";
  if (Math.abs(d) <= tol) return "text-ok";
  return d > 0 ? "text-over" : "text-warn";
}

/** Resumo: Meta × Total montado × Quanto falta ou excede. */
export function NutritionSummary({ totals, targets, weightKg, compact = false, simulating }: { totals: Totals; targets: ResolvedTargets | null; weightKg?: number | null; compact?: boolean; simulating?: boolean }) {
  const rows = compare(totals, targets, weightKg);
  const w = targets?.referenceWeightKg ?? weightKg;
  return (
    <div data-testid="resumo" className="text-sm">
      {simulating && <div className="mb-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Simulando alternativa (não altera o plano)</div>}
      <table className={`num w-full ${compact ? "whitespace-nowrap text-[13px]" : ""}`}>
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <th className="py-1 font-semibold"></th>
            <th className="py-1 text-right font-semibold">Meta</th>
            <th className="py-1 text-right font-semibold">{compact ? "Montado" : "Total montado"}</th>
            <th className="py-1 text-right font-semibold">{compact ? "Diferença" : "Falta/excede"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isE = r.key === "energy_kcal";
            const unit = isE ? "kcal" : "g";
            return (
              <tr key={r.key} className="border-t border-navy-900/[0.06] align-top" data-nutrient={r.key}>
                <td className="py-1.5 pr-2 font-medium">{NUTRIENTS[r.key].label}</td>
                <td className="py-1.5 text-right">
                  <div data-testid={`meta-${r.key}`}>{r.target === null ? "—" : `${fmt(r.target, isE ? 0 : 1)} ${unit}`}</div>
                  {!isE && !compact && r.target !== null && <div className="text-[11px] text-slate-500">{fmt(r.targetGPerKg, 2)} g/kg · {fmt(r.targetPctOfTargetKcal, 0)}%</div>}
                </td>
                <td className="py-1.5 text-right">
                  <div data-testid={`total-${r.key}`} data-value={r.assembled ?? ""}>{r.assembled === null ? "desconhecido" : `${fmt(r.assembled, isE ? 0 : 1)} ${unit}`}{!r.complete && <span title="Há alimentos sem esse valor na tabela: total parcial" className="text-warn">*</span>}</div>
                  {!isE && !compact && r.assembled !== null && <div className="text-[11px] text-slate-500">{fmt(r.assembledGPerKg, 2)} g/kg · {fmt(r.assembledPctOfAssembledKcal, 0)}% VET montado</div>}
                </td>
                <td className={`py-1.5 text-right font-semibold ${deltaClass(r.delta, isE ? 50 : 5)}`} data-testid={`delta-${r.key}`}>
                  {r.delta === null ? "—" : `${fmtSigned(r.delta, isE ? 0 : 1)} ${unit}`}
                  <div className="text-[11px] font-normal text-slate-500">{r.delta === null ? "" : r.delta < 0 ? "falta" : r.delta > 0 ? "excede" : "na meta"}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!compact && (
        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          g/kg: peso de referência {w ? `${fmt(w, 1)} kg` : "não definido"}{targets ? "" : ""}. % VET montado: denominador = kcal totais montadas (tabela). Metas em % usam a meta energética como denominador. Macros convertidos a 4/4/9 kcal/g. * total parcial: algum alimento não tem esse valor na tabela.
        </p>
      )}
      {targets && !compact && Object.values(targets.macros).length > 0 && (
        <p className="mt-1 text-[11px] text-slate-500">
          Metas definidas em: {Object.values(targets.macros).map((m) => `${NUTRIENTS[m!.key].short} ${MACRO_MODE_LABEL[m!.spec.mode]}`).join(" · ")}.
        </p>
      )}
    </div>
  );
}
