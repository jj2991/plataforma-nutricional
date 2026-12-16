"use client";
/** Linha do tempo reutilizada em Consultas, Anamnese, Avaliação física, Metas e Plano alimentar. */
import { useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";

export interface TimelineItem { key: string; date: string; title: string; chips?: React.ReactNode; body: React.ReactNode; actions?: React.ReactNode; testId?: string }

const dt = (d: string) => new Date(d.length === 10 ? `${d}T12:00` : d);
export const dayKey = (d: string) => (d.length === 10 ? d : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(d)));

export function DateBadge({ date }: { date: string }) {
  const d = dt(date);
  return (
    <div className="grid w-14 shrink-0 place-items-center rounded-2xl bg-navy-900 py-1.5 text-white">
      <span className="text-xl font-bold leading-none">{d.getDate()}</span>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-white/70">{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")} {String(d.getFullYear()).slice(2)}</span>
    </div>
  );
}

export function Timeline({ title, newLabel, adding, setAdding, form, items, empty, openFirst = false, openKey, testId }: {
  title: string; newLabel?: string; adding?: boolean; setAdding?: (v: boolean) => void; form?: React.ReactNode;
  items: TimelineItem[] | null; empty: string; openFirst?: boolean; testId?: string;
  /** registro que acabou de ser salvo: aparece aberto */ openKey?: string | null;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (k: string, i: number) => open[k] ?? ((openFirst && i === 0) || k === openKey);
  return (
    <div className="space-y-4" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {newLabel && setAdding && <button className={adding ? "btn" : "btn-primary"} onClick={() => setAdding(!adding)}>{adding ? <><X size={16} /> Fechar</> : <><Plus size={16} /> {newLabel}</>}</button>}
      </div>
      {adding && form}
      {items === null && <p className="text-sm text-slate-500">Carregando…</p>}
      {items?.length === 0 && !adding && <div className="card p-6 text-center text-sm text-slate-500">{empty}</div>}
      {!!items?.length && (
        <ol className="relative space-y-3 pl-5 before:absolute before:bottom-3 before:left-[7px] sm:pl-6 sm:before:left-[9px] before:top-3 before:w-0.5 before:rounded-full before:bg-navy-900/10">
          {items.map((it, i) => {
            const o = isOpen(it.key, i);
            return (
              <li key={it.key} className="relative min-w-0">
                <span className="absolute -left-5 top-6 grid h-4 w-4 sm:-left-6 sm:h-5 sm:w-5 place-items-center rounded-full bg-brand-600 ring-4 ring-[#f2f3f8] [.tema-escuro_&]:ring-0" aria-hidden />
                <article className="card overflow-hidden" data-testid={it.testId ?? "item-linha-do-tempo"}>
                  <button className="flex w-full items-center gap-3 p-3 text-left sm:gap-4 sm:p-4 transition hover:bg-white/50" aria-expanded={o} onClick={() => setOpen({ ...open, [it.key]: !o })}>
                    <DateBadge date={it.date} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[16px] font-bold leading-snug">{it.title}</div>
                      {it.chips && <div className="mt-1 flex flex-wrap gap-1.5">{it.chips}</div>}
                    </div>
                    <ChevronDown size={20} className={`shrink-0 text-slate-400 transition-transform ${o ? "rotate-180" : ""}`} />
                  </button>
                  {o && (
                    <div className="min-w-0 border-t border-navy-900/[0.06] p-3 sm:p-4">
                      {it.body}
                      {it.actions && <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-navy-900/[0.06] pt-3">{it.actions}</div>}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function Section({ icon, title, children, action, className = "", testId }: { icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode; className?: string; testId?: string }) {
  return (
    <section className={`rounded-2xl bg-white/45 p-3 ${className}`} data-testid={testId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-navy-800"><span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-white">{icon}</span>{title}</h4>
        {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
      </div>
      {children}
    </section>
  );
}
