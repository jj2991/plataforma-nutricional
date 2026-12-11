"use client";
import { fmt } from "@porcao/core";
import { axisDate, chartLabels } from "@/lib/assessment-compare";

export interface EvolutionPoint { date: string; weightKg: number | null; fatPct: number | null; leanPct?: number | null; leanKg: number | null; waistCm: number | null; fatKg?: number | null; bmi?: number | null; skinSum?: number | null; abdomenCm?: number | null }

// Ordem pedida pelo Jorge (11/12): peso, % gordura, % massa magra, massa gorda, massa magra, cintura, abdômen.
const METRICS: { key: keyof Omit<EvolutionPoint, "date">; label: string; unit: string; color: string; goodWhenDown: boolean }[] = [
  { key: "weightKg", label: "Peso", unit: "kg", color: "#1B1C38", goodWhenDown: true },
  { key: "fatPct", label: "% de gordura", unit: "%", color: "#469D53", goodWhenDown: true },
  { key: "leanPct", label: "% de massa magra", unit: "%", color: "#0F766E", goodWhenDown: false },
  { key: "fatKg", label: "Massa gorda", unit: "kg", color: "#C2410C", goodWhenDown: true },
  { key: "leanKg", label: "Massa magra", unit: "kg", color: "#3B6FD8", goodWhenDown: false },
  { key: "waistCm", label: "Cintura", unit: "cm", color: "#B45309", goodWhenDown: true },
  { key: "abdomenCm", label: "Abdômen", unit: "cm", color: "#0E7490", goodWhenDown: true },
];

/** Um gráfico por medida (escalas diferentes não dividem o mesmo eixo), 3 por linha. */
export function EvolutionCharts({ points, compact }: { points: EvolutionPoint[]; compact?: boolean }) {
  const metrics = METRICS.filter((m) => points.filter((p) => p[m.key] !== null && p[m.key] !== undefined).length >= 2);
  if (!metrics.length) return null;
  return (
    <div className={`mb-3 grid gap-3 ${compact ? "grid-cols-1 sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`} data-testid="graficos-evolucao">
      {metrics.map((m) => <MiniChart key={m.key} metric={m} points={points.filter((p) => p[m.key] !== null && p[m.key] !== undefined)} />)}
    </div>
  );
}

function MiniChart({ metric, points }: { metric: (typeof METRICS)[number]; points: EvolutionPoint[] }) {
  const vals = points.map((p) => p[metric.key] as number);
  const first = vals[0], last = vals[vals.length - 1];
  const delta = last - first;
  const good = Math.abs(delta) < 1e-9 ? null : (delta < 0) === metric.goodWhenDown;
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.22 || 1;
  const lo = min - pad, hi = max + pad;
  // Eixo do tempo proporcional às datas: consultas próximas ficam próximas.
  const t = points.map((p) => new Date(p.date + "T12:00").getTime());
  const W = 360, H = 170, L = 16, R = 16, T = 22, B = 24;
  const span = t[t.length - 1] - t[0];
  const x = (i: number) => L + (span ? (t[i] - t[0]) / span : i / Math.max(1, t.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const xs = vals.map((_, i) => x(i));
  const { values, dates } = chartLabels(xs, vals, 34, 54);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${xs[xs.length - 1].toFixed(1)},${H - B} L${xs[0].toFixed(1)},${H - B} Z`;
  const id = `g-${metric.key}`;
  const anchor = (i: number) => (xs[i] < L + 18 ? "start" : xs[i] > W - R - 18 ? "end" : "middle");
  const r = vals.length > 12 ? 2.6 : 3.6;
  return (
    <figure className="rounded-2xl bg-white/60 p-3.5" aria-label={`${metric.label}: de ${fmt(first, 1)} para ${fmt(last, 1)} ${metric.unit}`}>
      <figcaption className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-slate-500">{metric.label}</span>
        <span className={`num text-sm font-bold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{delta > 0 ? "+" : ""}{fmt(delta, 1)} {metric.unit}</span>
      </figcaption>
      <div className="num text-xl font-bold text-navy-900">{fmt(last, 1)} <span className="text-xs font-medium text-slate-500">{metric.unit}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-hidden>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={metric.color} stopOpacity="0.22" /><stop offset="100%" stopColor={metric.color} stopOpacity="0" /></linearGradient></defs>
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#E5E7EB" />
        <path d={area} fill={`url(#${id})`} />
        <path d={d} fill="none" stroke={metric.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {vals.map((v, i) => (
          <g key={i}>
            <circle cx={xs[i]} cy={y(v)} r={r} fill="#fff" stroke={metric.color} strokeWidth="2"><title>{`${new Date(points[i].date + "T12:00").toLocaleDateString("pt-BR")}: ${fmt(v, 1)} ${metric.unit}`}</title></circle>
            {values.has(i) && <text x={xs[i]} y={y(v) - 9} fontSize="12" fontWeight="600" textAnchor={anchor(i)} fill="#1B1C38" paintOrder="stroke" stroke="#fff" strokeWidth="3">{fmt(v, 1)}</text>}
            {dates.has(i) && <text x={xs[i]} y={H - 6} fontSize="11" textAnchor={anchor(i)} fill="#6B7280">{axisDate(points[i].date)}</text>}
          </g>
        ))}
      </svg>
    </figure>
  );
}
