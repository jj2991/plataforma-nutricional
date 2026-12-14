"use client";
/**
 * Janela "Composição completa" (Jorge, 14/12): todos os nutrientes do alimento escolhido — energia, macros,
 * fibra e açúcares, gorduras, minerais e vitaminas — na quantidade escolhida e na base da tabela (ex.: 100 g).
 */
import { Fragment } from "react";
import { fmt, NUTRIENT_GROUPS, NUTRIENT_KEYS, NUTRIENTS, type ItemResult, type FoodSnapshot, type NutrientValue } from "@porcao/core";
import { Sheet } from "./Sheet";

const show = (v: number | null, unit: string) => (v === null ? <span className="text-slate-400">sem dado</span> : `${fmt(v, Math.abs(v) < 10 ? 2 : v < 100 ? 1 : 0)} ${unit}`);
const baseValue = (v: NutrientValue | undefined): number | null | "tr" => (v === undefined || v === null ? null : typeof v === "number" ? v : "tr");

export function FoodComposition({ food, result, quantityLabel, onClose, level = 2 }: { food: FoodSnapshot; result: ItemResult | null; quantityLabel: string; onClose: () => void; level?: number }) {
  const groups = Object.keys(NUTRIENT_GROUPS) as (keyof typeof NUTRIENT_GROUPS)[];
  const baseLabel = `${fmt(food.basisGrams)} g`;
  return (
    <Sheet title="Composição completa" onClose={onClose} level={level} testId="composicao-alimento" footer={<button className="btn-primary" onClick={onClose}>Fechar</button>}>
      <div className="text-sm"><b>{food.name}</b>{food.brand ? ` — ${food.brand}` : ""}</div>
      <div className="grid gap-3">
        {groups.map((g) => {
          const keys = NUTRIENT_KEYS.filter((k) => NUTRIENTS[k].group === g);
          return (
            <div key={g} className="rounded-2xl bg-white/70 p-3">
              <div className="mb-1 grid grid-cols-[1fr_auto_auto] gap-x-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <span>{NUTRIENT_GROUPS[g]}</span><span className="w-24 text-right">{quantityLabel}</span><span className="w-20 text-right">em {baseLabel}</span>
              </div>
              <dl className="num grid grid-cols-[1fr_auto_auto] gap-x-4 text-sm">
                {keys.map((k) => {
                  const b = baseValue(food.nutrients[k]);
                  const q = result && !result.error ? result.totals[k] : null;
                  return (
                    <Fragment key={k}>
                      <dt className="text-slate-600">{NUTRIENTS[k].label}</dt>
                      <dd className="w-24 text-right font-semibold" data-nutriente={k}>{b === "tr" ? "traço" : show(q?.value ?? null, NUTRIENTS[k].unit)}</dd>
                      <dd className="w-20 text-right text-slate-500">{b === "tr" ? "traço" : show(b, NUTRIENTS[k].unit)}</dd>
                    </Fragment>
                  );
                })}
              </dl>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">“sem dado”: a tabela de origem não publica esse nutriente para este alimento.</p>
    </Sheet>
  );
}
