/**
 * Metas de energia e macronutrientes.
 * Distribuição convencional: 4 kcal/g PTN, 4 kcal/g CHO, 9 kcal/g LIP (Atwater).
 */
import { z } from "zod";
import { ATWATER, MACRO_KEYS, type MacroKey, type Totals } from "./nutrients";

export const MACRO_MODES = ["g_per_kg", "g_per_day", "pct_energy"] as const;
export type MacroMode = (typeof MACRO_MODES)[number];
export const MACRO_MODE_LABEL: Record<MacroMode, string> = {
  g_per_kg: "g/kg/dia",
  g_per_day: "g/dia",
  pct_energy: "% da meta energética",
};

export interface MacroSpec {
  mode: MacroMode;
  value: number;
}

export interface TargetInput {
  energyKcal: number; // meta final prescrita
  referenceWeightKg: number;
  referenceWeightDate?: string | null; // data da pesagem usada
  referenceWeightNote?: string | null; // "peso atual", "peso ajustado"…
  macros: Partial<Record<MacroKey, MacroSpec>>;
}

export const targetInputSchema = z.object({
  energyKcal: z.number().positive().max(10000),
  referenceWeightKg: z.number().positive().max(400),
  referenceWeightDate: z.string().nullish(),
  referenceWeightNote: z.string().nullish(),
  macros: z.record(
    z.enum(MACRO_KEYS),
    z.object({ mode: z.enum(MACRO_MODES), value: z.number().min(0) }),
  ),
});

export interface ResolvedMacro {
  key: MacroKey;
  spec: MacroSpec;
  gPerDay: number;
  gPerKg: number;
  kcal: number;
  /** percentual da META energética (denominador = energyKcal da meta) */
  pctOfTargetEnergy: number;
}

export interface ResolvedTargets {
  energyKcal: number;
  referenceWeightKg: number;
  macros: Partial<Record<MacroKey, ResolvedMacro>>;
  /** kcal da meta ainda não atribuídas a nenhum macro (pode ser negativa = excede) */
  unallocatedKcal: number;
}

export function resolveMacro(key: MacroKey, spec: MacroSpec, energyKcal: number, weightKg: number): ResolvedMacro {
  const f = ATWATER[key];
  let g: number;
  if (spec.mode === "g_per_kg") g = spec.value * weightKg;
  else if (spec.mode === "g_per_day") g = spec.value;
  else g = (spec.value / 100) * energyKcal / f;
  const kcal = g * f;
  return {
    key,
    spec,
    gPerDay: g,
    gPerKg: weightKg > 0 ? g / weightKg : NaN,
    kcal,
    pctOfTargetEnergy: energyKcal > 0 ? (kcal / energyKcal) * 100 : NaN,
  };
}

export function resolveTargets(t: TargetInput): ResolvedTargets {
  const macros: ResolvedTargets["macros"] = {};
  let allocated = 0;
  for (const k of MACRO_KEYS) {
    const spec = t.macros[k];
    if (!spec) continue;
    const r = resolveMacro(k, spec, t.energyKcal, t.referenceWeightKg);
    macros[k] = r;
    allocated += r.kcal;
  }
  return {
    energyKcal: t.energyKcal,
    referenceWeightKg: t.referenceWeightKg,
    macros,
    unallocatedKcal: t.energyKcal - allocated,
  };
}

/** Edita um macro preservando os demais. Não redistribui nada sozinho. */
export function setMacro(t: TargetInput, key: MacroKey, spec: MacroSpec): TargetInput {
  return { ...t, macros: { ...t.macros, [key]: spec } };
}

/**
 * Ação explícita: atribui o saldo de kcal ainda disponível a um macro,
 * mantendo o modo de entrada escolhido para ele.
 */
export function redistributeRemaining(t: TargetInput, into: MacroKey): TargetInput {
  const r = resolveTargets(t);
  const current = r.macros[into];
  const currentKcal = current?.kcal ?? 0;
  const newKcal = Math.max(0, currentKcal + r.unallocatedKcal);
  const g = newKcal / ATWATER[into];
  const mode = current?.spec.mode ?? "g_per_day";
  const value =
    mode === "g_per_kg" ? g / t.referenceWeightKg : mode === "g_per_day" ? g : (newKcal / t.energyKcal) * 100;
  return setMacro(t, into, { mode, value });
}

export interface ComparisonRow {
  key: "energy_kcal" | MacroKey;
  target: number | null;
  assembled: number | null;
  /** assembled − target: positivo = excede, negativo = falta */
  delta: number | null;
  complete: boolean;
  assembledGPerKg?: number | null;
  /** % da energia TOTAL MONTADA (denominador = kcal montadas pela tabela) */
  assembledPctOfAssembledKcal?: number | null;
  /** % da META energética (denominador = meta de kcal) */
  assembledPctOfTargetKcal?: number | null;
  targetGPerKg?: number | null;
  targetPctOfTargetKcal?: number | null;
}

/** Meta × total montado × quanto falta/excede. */
export function compare(totals: Totals, targets: ResolvedTargets | null, weightKg?: number | null): ComparisonRow[] {
  const w = targets?.referenceWeightKg ?? weightKg ?? null;
  const assembledKcal = totals.energy_kcal.value;
  const rows: ComparisonRow[] = [];
  const tk = targets?.energyKcal ?? null;
  rows.push({
    key: "energy_kcal",
    target: tk,
    assembled: assembledKcal,
    delta: tk !== null && assembledKcal !== null ? assembledKcal - tk : null,
    complete: totals.energy_kcal.complete,
  });
  for (const k of MACRO_KEYS) {
    const a = totals[k].value;
    const tm = targets?.macros[k] ?? null;
    rows.push({
      key: k,
      target: tm?.gPerDay ?? null,
      assembled: a,
      delta: tm && a !== null ? a - tm.gPerDay : null,
      complete: totals[k].complete,
      assembledGPerKg: a !== null && w ? a / w : null,
      assembledPctOfAssembledKcal: a !== null && assembledKcal ? ((a * ATWATER[k]) / assembledKcal) * 100 : null,
      assembledPctOfTargetKcal: a !== null && tk ? ((a * ATWATER[k]) / tk) * 100 : null,
      targetGPerKg: tm?.gPerKg ?? null,
      targetPctOfTargetKcal: tm?.pctOfTargetEnergy ?? null,
    });
  }
  return rows;
}
