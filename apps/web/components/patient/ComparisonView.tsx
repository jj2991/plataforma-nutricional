"use client";
/** Gráficos + quadro numérico de avaliações: usado na Evolução geral e no Comparador. */
import { Fragment } from "react";
import { fmt } from "@porcao/core";
import { EvolutionCharts } from "./EvolutionCharts";
import { shortDate, type Comparison } from "@/lib/assessment-compare";

export function ComparisonView({ c, testId = "quadro-evolucao", footnote = "Diferença entre as duas últimas avaliações com a medida.", legend = true }: { c: Comparison; testId?: string; footnote?: string; legend?: boolean }) {
  const n = c.dates.length;
  return (
    <>
      <EvolutionCharts points={c.points.filter((p) => p.weightKg !== null || p.fatPct !== null || p.waistCm !== null)} />
      <div className="overflow-x-auto">
        <table className="num w-full text-sm" data-testid={testId}>
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-1 pr-3 text-left font-semibold">Medida</th>
              {c.dates.map((d, i) => <th key={i} className="px-2 py-1 text-right font-semibold">{shortDate(d)}</th>)}
              {n > 1 && <th className="px-2 py-1 text-right font-semibold">Diferença</th>}
            </tr>
            <tr className="text-[11px] text-slate-500">
              <td className="pr-3">Método</td>
              {c.methods.map((m, i) => <td key={i} className="px-2 text-right">{m}{c.methodChanged[i] && <span className="ml-1 text-warn" title="Método diferente da avaliação anterior: comparação limitada">⚠</span>}</td>)}
              {n > 1 && <td />}
            </tr>
          </thead>
          {c.groups.map((g) => (
            <tbody key={g.title}>
              <tr><td colSpan={n + 2} className="pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.title}</td></tr>
              {g.rows.map((r) => (
                <Fragment key={r.key}>
                {r.gapBefore && <tr aria-hidden><td colSpan={n + 2} className="h-4" /></tr>}
                <tr className="border-t border-navy-900/[0.06]">
                  <td className="py-1 pr-3 text-left">{r.label}</td>
                  {r.values.map((v, i) => <td key={i} className="px-2 py-1 text-right">{v === null ? "—" : fmt(v, r.dec)}</td>)}
                  {n > 1 && <td className={`px-2 py-1 text-right font-semibold ${r.good === null ? "text-slate-600" : r.good ? "text-brand-700" : "text-over"}`}>{r.delta === null ? "—" : `${r.delta > 0 ? "+" : ""}${fmt(r.delta, r.dec)}`}</td>}
                </tr>
                </Fragment>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {legend && <p className="mt-2 text-[11px] text-slate-500">{footnote} Verde: melhora · vermelho: piora (peso, gordura e medidas descendo; massa magra subindo).</p>}
    </>
  );
}
