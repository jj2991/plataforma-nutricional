"use client";
/** Alimentos › Cardápios: modelos de dia inteiro salvos a partir do plano de um paciente. */
import { useEffect, useState } from "react";
import { computeDay, fmt, itemText, referenceOption, type PlanDocument } from "@porcao/core";
import { api } from "@/lib/api-client";

type DayTpl = { id: string; name: string; document: PlanDocument; createdAt: string };

export function MenusTab() {
  const [list, setList] = useState<DayTpl[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<DayTpl[]>("/day-templates").then(setList).catch(() => setList([])); }, []);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Cardápio é um dia inteiro pronto. Para criar, monte o dia no plano alimentar de um paciente e use “Salvar dia como modelo”.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {(list ?? []).map((t) => {
          const day = t.document.days[0];
          const tot = day ? computeDay(day, {}) : null;
          return (
            <div key={t.id} className="card p-4" data-testid="cardapio">
              <button className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(open === t.id ? null : t.id)}>
                <span className="font-semibold">{t.name}</span>
                {tot && <span className="num text-xs text-slate-600">{fmt(tot.energy_kcal.value)} kcal · P {fmt(tot.protein_g.value, 1)} · C {fmt(tot.carbohydrate_g.value, 1)} · L {fmt(tot.lipids_g.value, 1)}</span>}
              </button>
              <div className="mt-1 text-xs text-slate-500">{day?.slots.map((s) => `${s.time} ${s.label}`).join(" · ")}</div>
              {open === t.id && day && (
                <div className="mt-2 space-y-2 text-sm">
                  {day.slots.map((s) => (
                    <div key={s.id}><div className="text-xs font-semibold uppercase text-slate-500">{s.time} · {s.label}</div>
                      <ul className="ml-1">{referenceOption(s)?.items.map((i) => { const x = itemText(i); return <li key={i.id}>{x.text}{x.quantity ? ` — ${x.quantity}` : ""}</li>; })}</ul></div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {list && !list.length && <p className="text-sm text-slate-500">Nenhum cardápio salvo ainda.</p>}
      </div>
    </div>
  );
}
