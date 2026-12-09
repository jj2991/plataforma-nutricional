"use client";
/** Configurações › Agenda: horário de atendimento (limita a grade), dias de atendimento e cores dos três tipos. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, RotateCcw } from "lucide-react";
import { api } from "@/lib/api-client";
import { AGENDA_DEFAULTS, KIND, agendaVars, type AgendaSettings } from "@/lib/agenda";

const PALETTE = ["#0ea5e9", "#2563eb", "#1b1c38", "#8b5cf6", "#d946ef", "#ec4899", "#ef4444", "#f97316", "#eab308", "#469d53", "#14b8a6", "#94a3b8", "#64748b"];
const DAYS: [number, string][] = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [0, "Dom"]];
const TYPES = ["consulta", "previsao", "livre"] as const;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function AgendaConfig({ initial }: { initial: AgendaSettings }) {
  const router = useRouter();
  const [s, setS] = useState<AgendaSettings>(initial);
  const [state, setState] = useState<"" | "salvando" | "salvo">("");
  const [err, setErr] = useState("");
  const set = (p: Partial<AgendaSettings>) => { setS({ ...s, ...p }); setState(""); };
  const color = (k: (typeof TYPES)[number], v: string) => set({ colors: { ...s.colors, [k]: v } });
  const toggleDay = (d: number) => set({ days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d].sort() });

  async function save() {
    setErr("");
    if (s.endHour <= s.startHour) return setErr("O fim do atendimento precisa ser depois do início.");
    if (!s.days.length) return setErr("Escolha ao menos um dia de atendimento.");
    setState("salvando");
    try { setS(await api<AgendaSettings>("/settings/agenda", { method: "PUT", body: s })); setState("salvo"); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível salvar"); setState(""); }
  }

  return (
    <section className="card space-y-4 p-4" data-testid="config-agenda" style={agendaVars(s)}>
      <div>
        <h2 className="text-sm font-semibold">Agenda</h2>
        <p className="text-xs text-slate-500">A grade da agenda mostra só o horário e os dias de atendimento. Se algo for marcado fora disso, a agenda estica para mostrar.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr] sm:items-end">
        <div><label className="label" htmlFor="ag-inicio">Início do atendimento</label>
          <select id="ag-inicio" className="input" value={s.startHour} onChange={(e) => set({ startHour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}</option>)}
          </select></div>
        <div><label className="label" htmlFor="ag-fim">Fim do atendimento</label>
          <select id="ag-fim" className="input" value={s.endHour} onChange={(e) => set({ endHour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{h === 24 ? "24:00" : hh(h)}</option>)}
          </select></div>
        <div><span className="label">Dias de atendimento</span>
          <div className="flex flex-wrap gap-1.5">{DAYS.map(([d, l]) => (
            <button key={d} type="button" aria-pressed={s.days.includes(d)} onClick={() => toggleDay(d)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${s.days.includes(d) ? "border-transparent bg-navy-900 text-white" : "border-slate-200 bg-white text-slate-500"}`}>{l}</button>
          ))}</div></div>
      </div>

      <div className="space-y-2.5">
        <span className="label">Cores das tags</span>
        {TYPES.map((k) => (
          <div key={k} className="flex flex-wrap items-center gap-2" data-testid={`cor-${k}`}>
            <span className={`w-40 shrink-0 rounded-lg border px-2 py-1 text-xs font-semibold ${KIND[k].block}`}>{KIND[k].label}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PALETTE.map((c) => (
                <button key={c} type="button" aria-label={`${KIND[k].label}: cor ${c}`} onClick={() => color(k, c)}
                  className={`grid h-6 w-6 place-items-center rounded-full ring-offset-2 transition ${s.colors[k] === c ? "ring-2 ring-navy-900" : "hover:scale-110"}`} style={{ background: c }}>
                  {s.colors[k] === c && <Check size={12} className="text-white" />}
                </button>
              ))}
              <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-dashed border-slate-300 bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Outra cor">
                <input type="color" aria-label={`${KIND[k].label}: outra cor`} className="absolute inset-0 cursor-pointer opacity-0" value={s.colors[k]} onChange={(e) => color(k, e.target.value)} />
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={save} disabled={state === "salvando"}>{state === "salvando" ? "Salvando…" : "Salvar agenda"}</button>
        <button className="btn-ghost" type="button" onClick={() => set({ colors: AGENDA_DEFAULTS.colors })}><RotateCcw size={12} />Cores padrão</button>
        {state === "salvo" && <span className="text-xs font-semibold text-ok" role="status">Salvo. A agenda já usa a nova configuração.</span>}
        {err && <span className="text-xs font-semibold text-over" role="alert">{err}</span>}
      </div>
    </section>
  );
}
