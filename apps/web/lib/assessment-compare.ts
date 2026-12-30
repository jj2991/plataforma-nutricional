/**
 * Comparação de avaliações físicas: as mesmas linhas da "Evolução geral", usadas na tela
 * (comparador e evolução) e no PDF. Valores ausentes viram null e nunca quebram a conta.
 */
import { ageOn, armAreas, armOf, CIRCUMFERENCES, compositionMethodLabel, compositionSummary, SKINFOLD_ORDER, SKINFOLD_SITES, waistHipRatio, type CompositionSummary } from "@porcao/core";

export interface AssessmentLike {
  id: string; date: string; weightKg: number | null; heightCm: number | null; method: string | null;
  circumferences: Record<string, { right?: number | null; left?: number | null; value?: number | null } | undefined> | null;
  skinfolds: Record<string, number | null | undefined> | null;
  bioimpedance: { bodyFatPct?: number; resistance?: number; reactance?: number } | null;
  result: unknown;
}
export interface PatientLike { sex: "M" | "F" | null; birthDate: string | null }

export const methodName = (m: string | null) => (m ? compositionMethodLabel(m) : "sem composição");

const importedFat = (a: AssessmentLike) => (a.result as { imported?: { bodyFatPct?: number } } | null)?.imported?.bodyFatPct ?? null;
export const summaryOf = (a: AssessmentLike, p: PatientLike): CompositionSummary => compositionSummary({
  sex: p.sex, ageYears: p.birthDate ? ageOn(p.birthDate, new Date(a.date + "T12:00")) : null, knownFatPct: importedFat(a),
  weightKg: a.weightKg, heightCm: a.heightCm, method: a.method, skinfolds: (a.skinfolds ?? {}) as Record<string, number | null>,
  abdomenCm: a.circumferences?.abdomen?.value ?? null, bioFatPct: a.bioimpedance?.bodyFatPct ?? null,
  bioR: a.bioimpedance?.resistance ?? null, bioXc: a.bioimpedance?.reactance ?? null,
});

export interface CompareRow { key: string; label: string; unit: string; dec: number; values: (number | null)[]; delta: number | null; good: boolean | null;
  /** linha em branco antes (PDF e tela): RCQ, AMB e AGB ficam separados da soma de dobras */ gapBefore?: boolean }
export interface CompareGroup { title: string; rows: CompareRow[] }
export interface Comparison {
  dates: string[]; methods: string[]; methodChanged: boolean[];
  groups: CompareGroup[];
  /** Pontos para os gráficos (mesmo formato da Evolução geral) */
  points: { date: string; weightKg: number | null; fatPct: number | null; leanPct: number | null; leanKg: number | null; fatKg: number | null; bmi: number | null; skinSum: number | null; waistCm: number | null; abdomenCm: number | null }[];
}

const CIRC_GROUPS = ["tronco", "membros_sup", "membros_inf"] as const;
type Def = { key: string; label: string; unit: string; dec: number; get: (a: AssessmentLike, s: CompositionSummary) => number | null | undefined; downGood?: boolean; gapBefore?: boolean };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function compareAssessments(list: AssessmentLike[], p: PatientLike): Comparison {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const rows = sorted.map((a) => ({ a, s: summaryOf(a, p) }));
  // Pedido do Jorge (30/12): tronco, membros superiores e membros inferiores, nessa ordem
  const circ: Def[] = CIRC_GROUPS.flatMap((g) => Object.entries(CIRCUMFERENCES).filter(([, c]) => c.group === g)).flatMap(([k, c]) => c.sided
    ? [{ key: `c-${k}-d`, label: `${c.label} D`, unit: "cm", dec: 1, get: (a: AssessmentLike) => a.circumferences?.[k]?.right },
       { key: `c-${k}-e`, label: `${c.label} E`, unit: "cm", dec: 1, get: (a: AssessmentLike) => a.circumferences?.[k]?.left }]
    : [{ key: `c-${k}`, label: c.label, unit: "cm", dec: 1, get: (a: AssessmentLike) => a.circumferences?.[k]?.value, downGood: k === "waist" || k === "abdomen" || k === "hip" ? true : undefined }]);
  const defs: [string, Def[]][] = [
    ["Medidas e composição", [
      { key: "peso", label: "Peso", unit: "kg", dec: 1, get: (a) => a.weightKg, downGood: true },
      { key: "imc", label: "IMC", unit: "kg/m²", dec: 1, get: (_a, s) => s.bmi, downGood: true },
      { key: "pmg", label: "% Massa gorda", unit: "%", dec: 1, get: (_a, s) => s.fatPct, downGood: true },
      { key: "pmm", label: "% Massa magra", unit: "%", dec: 1, get: (_a, s) => s.leanPct, downGood: false },
      { key: "mg", label: "Massa gorda", unit: "kg", dec: 1, get: (_a, s) => s.fatKg, downGood: true },
      { key: "mm", label: "Massa magra", unit: "kg", dec: 1, get: (_a, s) => s.leanKg, downGood: false },
      { key: "soma", label: "Soma de dobras", unit: "mm", dec: 1, get: (_a, s) => s.skinfoldSumMm, downGood: true },
      // Pedido do Jorge (16/12): uma linha abaixo da soma de dobras
      { key: "rcq", label: "Razão cintura/quadril", unit: "", dec: 2, get: (a) => waistHipRatio(a.circumferences?.waist?.value, a.circumferences?.hip?.value), downGood: true, gapBefore: true },
      { key: "amb", label: "Área muscular do braço", unit: "cm²", dec: 1, get: (a) => { const r = armAreas(armOf(a.circumferences), a.skinfolds?.triceps, p.sex); return r ? r.ambCorrected ?? r.amb : null; }, downGood: false },
      { key: "agb", label: "Área de gordura do braço", unit: "cm²", dec: 1, get: (a) => armAreas(armOf(a.circumferences), a.skinfolds?.triceps, p.sex)?.agb, downGood: true },
    ]],
    ["Circunferências (cm)", circ],
    ["Dobras cutâneas (mm)", SKINFOLD_ORDER.map((k) => ({ key: `d-${k}`, label: SKINFOLD_SITES[k], unit: "mm", dec: 1, get: (a: AssessmentLike) => a.skinfolds?.[k], downGood: true }))],
  ];
  const groups = defs.map(([title, ds]) => ({
    title,
    rows: ds.map((d) => {
      const values = rows.map(({ a, s }) => num(d.get(a, s)));
      const known = values.filter((v): v is number => v !== null);
      // Diferença entre as duas últimas avaliações que têm a medida
      const delta = known.length > 1 ? known[known.length - 1] - known[known.length - 2] : null;
      const good = delta === null || Math.abs(delta) < 1e-9 || d.downGood === undefined ? null : (delta < 0) === d.downGood;
      return { key: d.key, label: d.label, unit: d.unit, dec: d.dec, values, delta, good, gapBefore: d.gapBefore };
    }).filter((r) => r.values.some((v) => v !== null))
      // a linha em branco fica antes da primeira das três que aparecer
      .map((r, i, all) => (all.findIndex((x) => x.key === "rcq" || x.key === "amb" || x.key === "agb") === i && i > 0 ? { ...r, gapBefore: true } : { ...r, gapBefore: undefined })),
  })).filter((g) => g.rows.length);
  return {
    dates: sorted.map((a) => a.date),
    methods: sorted.map((a) => methodName(a.method)),
    methodChanged: sorted.map((a, i) => i > 0 && !!a.method && !!sorted[i - 1].method && sorted[i - 1].method !== a.method),
    groups,
    points: rows.map(({ a, s }) => ({ date: a.date, weightKg: num(a.weightKg), fatPct: s.fatPct, leanPct: s.leanPct, leanKg: s.leanKg, fatKg: s.fatKg, bmi: s.bmi, skinSum: s.skinfoldSumMm, waistCm: num(a.circumferences?.waist?.value), abdomenCm: num(a.circumferences?.abdomen?.value) })),
  };
}

export const shortDate = (d: string) => new Date(d + "T12:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

/** Texto curto para WhatsApp/e-mail: principais diferenças entre a primeira e a última avaliação escolhida. */
export function comparisonText(c: Comparison, firstName: string, fmt: (n: number, d?: number) => string): string {
  const main = c.groups[0]?.rows ?? [];
  const lines = main.filter((r) => r.values.filter((v) => v !== null).length > 0).map((r) => {
    const known = r.values.filter((v): v is number => v !== null);
    const last = known[known.length - 1];
    return `• ${r.label}: ${fmt(last, r.dec)} ${r.unit}${r.delta !== null ? ` (${r.delta > 0 ? "+" : ""}${fmt(r.delta, r.dec)})` : ""}`;
  });
  const span = c.dates.length > 1 ? `de ${shortDate(c.dates[0])} a ${shortDate(c.dates[c.dates.length - 1])}` : `de ${shortDate(c.dates[0])}`;
  return [`Olá, ${firstName}! Segue a comparação das suas avaliações físicas ${span}:`, ...lines].join("\n");
}

/** Data curta para eixo de gráfico: "set 25". */
export const axisDate = (d: string) => {
  const x = new Date(d + "T12:00");
  return `${x.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")} ${String(x.getFullYear()).slice(2)}`;
};
/**
 * Quais pontos ganham rótulo sem encavalar: valores na primeira, na última, no menor e no maior
 * (e outros só se sobrar espaço); datas espaçadas de forma regular, sempre com a primeira e a última.
 */
export function chartLabels(xs: number[], vals: number[], minGapValue: number, minGapDate: number) {
  const n = xs.length;
  const pick = (order: number[], gap: number) => {
    const chosen: number[] = [];
    for (const i of order) if (i >= 0 && i < n && !chosen.includes(i) && chosen.every((j) => Math.abs(xs[j] - xs[i]) >= gap)) chosen.push(i);
    return new Set(chosen);
  };
  const iMin = vals.indexOf(Math.min(...vals)), iMax = vals.indexOf(Math.max(...vals));
  const values = pick([n - 1, 0, iMax, iMin, ...Array.from({ length: n }, (_, i) => i)], minGapValue);
  const span = xs[n - 1] - xs[0];
  const slots = Math.max(1, Math.floor(span / minGapDate));
  const even = Array.from({ length: slots + 1 }, (_, k) => {
    const target = xs[0] + (span * k) / slots;
    let best = 0; xs.forEach((x, i) => { if (Math.abs(x - target) < Math.abs(xs[best] - target)) best = i; });
    return best;
  });
  const dates = pick([0, n - 1, ...even], minGapDate);
  return { values, dates };
}
