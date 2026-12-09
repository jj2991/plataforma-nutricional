"use client";
import { fmt } from "@porcao/core";

export interface EvolutionPoint { date: string; weightKg: number | null; fatPct: number | null; leanKg: number | null; waistCm: number | null; fatKg?: number | null; bmi?: number | null; skinSum?: number | null; abdomenCm?: number | null }

const METRICS: { key: keyof Omit<EvolutionPoint, "date">; label: string; unit: string; color: string; goodWhenDown: boolean }[] = [
  { key: "weightKg", label: "Peso", unit: "kg", color: "#1B1C38", goodWhenDown: true },
  { key: "fatPct", label: "% de gordura", unit: "%", color: "#469D53", goodWhenDown: true },
  { key: "leanKg", label: "Massa magra", unit: "kg", color: "#3B6FD8", goodWhenDown: false },
  { key: "fatKg", label: "Massa gorda", unit: "kg", color: "#C2410C", goodWhenDown: true },
  { key: "skinSum", label: "Soma de dobras", unit: "mm", color: "#7C3AED", goodWhenDown: true },
  { key: "waistCm", label: "Cintura", unit: "cm", color: "#B45309", goodWhenDown: true },
  { key: "abdomenCm", label: "Abdômen", unit: "cm", color: "#0E7490", goodWhenDown: true },
  { key: "bmi", label: "IMC", unit: "kg/m²", color: "#475569", goodWhenDown: true },
];

/** Um gráfico pequeno por medida (escalas diferentes não dividem o mesmo eixo). */
export function EvolutionCharts({ points, compact }: { points: EvolutionPoint[]; compact?: boolean }) {
  const metrics = METRICS.filter((m) => points.filter((p) => p[m.key] !== null && p[m.key] !== undefined).length >= 2);
  if (!metrics.length) return null;
  return (
    <div className={`mb-3 grid gap-3 ${compact ? "grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4"}`} data-testid="graficos-evolucao">
      {metrics.map((m) => <MiniChart key={m.key} metric={m} points={points.filter((p) => p[m.key] !== null && p[m.key] !== undefined)} />)}
    </div>
  );
}

function MiniChart({ metric, points }: { metric: (typeof METRICS)[number]; points: EvolutionPoint[] }) {
  const vals = points.map((p) => p[metric.key] as number);
  const first = vals[0], last = vals[vals.length - 1];
  const delta = last - first;
  const good = delta === 0 ? null : (delta < 0) === metric.goodWhenDown;
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.25 || 1;
  const lo = min - pad, hi = max + pad;
  const W = 240, H = 92, L = 8, R = 8, T = 20, B = 18;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${x(vals.length - 1).toFixed(1)},${H - B} L${x(0).toFixed(1)},${H - B} Z`;
  const id = `g-${metric.key}`;
  return (
    <figure className="rounded-2xl bg-white/60 p-3" aria-label={`${metric.label}: de ${fmt(first, 1)} para ${fmt(last, 1)} ${metric.unit}`}>
      <figcaption className="flex items-baseline justify-between">
        <span className="text-xs font-semibold text-slate-500">{metric.label}</span>
        <span className={`num text-xs font-bold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{delta > 0 ? "+" : ""}{fmt(delta, 1)} {metric.unit}</span>
      </figcaption>
      <div className="num text-lg font-bold text-navy-900">{fmt(last, 1)} <span className="text-xs font-medium text-slate-500">{metric.unit}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-hidden>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={metric.color} stopOpacity="0.25" /><stop offset="100%" stopColor={metric.color} stopOpacity="0" /></linearGradient></defs>
        <path d={area} fill={`url(#${id})`} />
        <path d={d} fill="none" stroke={metric.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {vals.map((v, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke={metric.color} strokeWidth="2" />
            <text x={x(i)} y={y(v) - 8} fontSize="10" textAnchor={i === 0 ? "start" : i === vals.length - 1 ? "end" : "middle"} fill="#1B1C38">{fmt(v, 1)}</text>
            <text x={x(i)} y={H - 4} fontSize="9" textAnchor={i === 0 ? "start" : i === vals.length - 1 ? "end" : "middle"} fill="#6B7280">{new Date(points[i].date + "T12:00").toLocaleDateString("pt-BR", { month: "short", year: "2-digit" })}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
