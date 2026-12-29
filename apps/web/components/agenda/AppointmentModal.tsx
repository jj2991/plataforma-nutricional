"use client";
/** Janela de agendamento: Consulta (paciente cadastrado), Previsão de retorno (só a data) ou Livre (texto). */
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarHeart, PencilLine, Search, Trash2, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { KIND, STATUS_OPTIONS, addDays, searchByName, type Kind, type Status } from "@/lib/agenda";
import { useConfirm } from "../ConfirmDialog";
import { NumberInput } from "../NumberInput";

export interface Draft {
  id?: string; kind: Kind; patientId: string | null; patientName?: string | null; notes: string;
  date: string; time: string; durationMin: number; modality: string; status: Status; fromForecastId?: string | null;
}
type P = { id: string; fullName: string };
/** Quantos nomes a lista mostra de uma vez (ela rola). */
const MAX_LIST = 100;

const TIPOS: { k: "consulta" | "previsao" | "livre"; icon: React.ReactNode; help: string }[] = [
  { k: "consulta", icon: <CalendarClock size={16} />, help: "Paciente com cadastro, com horário." },
  { k: "previsao", icon: <CalendarHeart size={16} />, help: "Data prevista do próximo retorno. Fica no topo do dia para você mandar mensagem." },
  { k: "livre", icon: <PencilLine size={16} />, help: "Escreva o que quiser, por exemplo o nome de um paciente novo sem cadastro." },
];

export function AppointmentModal({ initial, fixedPatient, baseDate, onClose, onSaved }: { initial: Draft; fixedPatient?: P; baseDate?: string; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [patients, setPatients] = useState<P[]>(fixedPatient ? [fixedPatient] : []);
  const [q, setQ] = useState(initial.patientName ?? fixedPatient?.fullName ?? "");
  const [showList, setShowList] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  useEffect(() => { if (!fixedPatient) api<P[]>("/patients").then(setPatients); }, [fixedPatient]);
  const matches = useMemo(() => searchByName(patients, q), [q, patients]);
  const kind = d.kind === "retorno" ? "consulta" : d.kind === "bloqueio" ? "livre" : d.kind;
  const forecast = kind === "previsao";
  const base = baseDate ?? d.date;

  async function save() {
    setErr(""); setBusy(true);
    try {
      const startsAt = forecast ? new Date(`${d.date}T12:00:00`) : new Date(`${d.date}T${d.time}:00`);
      const body = { kind, patientId: kind === "livre" ? null : d.patientId, notes: d.notes, startsAt: startsAt.toISOString(), durationMin: d.durationMin, modality: d.modality, status: d.status, fromForecastId: d.fromForecastId ?? null };
      if (d.id) await api(`/appointments/${d.id}`, { method: "PUT", body }); else await api("/appointments", { body });
      onSaved();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-navy-900/40 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Agendamento" data-testid="agendamento">
      {dialog}
      <div className="card my-auto w-full max-w-lg space-y-3 bg-white/95 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-[17px] font-bold">{d.id ? "Editar agendamento" : "Novo agendamento"}</h3>
          <button className="btn-ghost px-2" aria-label="Fechar" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Tipo">
          {TIPOS.map((t) => (
            <button key={t.k} type="button" role="radio" aria-checked={kind === t.k} onClick={() => setD({ ...d, kind: t.k, status: d.status === "realizada" && t.k !== kind ? "agendada" : d.status, date: t.k === "previsao" && !d.id && baseDate ? addDays(baseDate, 30) : d.date })}
              className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-2 text-xs font-semibold transition ${kind === t.k ? `${KIND[t.k].block} shadow` : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              {t.icon}{KIND[t.k].label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">{TIPOS.find((t) => t.k === kind)?.help}</p>

        {kind !== "livre" ? (
          <div className="relative">
            <div className="flex items-center justify-between"><label className="label" htmlFor="ag-pac">Paciente</label>{d.patientId && !fixedPatient && <a className="btn-ghost -mt-1 mb-0.5" href={`/pacientes/${d.patientId}`}>Ver perfil</a>}</div>
            {fixedPatient ? <div className="input bg-slate-50">{fixedPatient.fullName}</div> : <>
              <div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input id="ag-pac" className="input pl-9" placeholder="Buscar pelo nome ou qualquer sobrenome" autoComplete="off" value={q}
                  onFocus={() => setShowList(true)} onBlur={() => setTimeout(() => setShowList(false), 150)}
                  onChange={(e) => { setQ(e.target.value); setShowList(true); setD({ ...d, patientId: null }); }} /></div>
              {showList && matches.length > 0 && (
                <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-lg" role="listbox">
                  {matches.slice(0, MAX_LIST).map((p) => <li key={p.id}><button type="button" role="option" aria-selected={d.patientId === p.id} className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100" onMouseDown={(e) => e.preventDefault()} onClick={() => { setD({ ...d, patientId: p.id }); setQ(p.fullName); setShowList(false); }}>{p.fullName}</button></li>)}
                  {matches.length > MAX_LIST && <li className="px-3 py-2 text-[11px] text-slate-500">Mais {matches.length - MAX_LIST} pacientes. Digite outro nome ou sobrenome para filtrar.</li>}
                </ul>
              )}
              {showList && q && matches.length === 0 && <p className="mt-1 text-[11px] text-slate-500">Nenhum paciente com esse nome. Para quem ainda não tem cadastro, use “Livre”.</p>}
            </>}
          </div>
        ) : (
          <div><label className="label" htmlFor="ag-txt">Texto</label><input id="ag-txt" className="input" placeholder="Ex.: Kennede (paciente novo) · avaliação" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></div>
        )}

        <div className={`grid gap-2 ${forecast ? "grid-cols-1" : "grid-cols-[1fr_110px_90px]"}`}>
          <div><label className="label" htmlFor="ag-data">{forecast ? "Data prevista" : "Data"}</label><input id="ag-data" type="date" className="input" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></div>
          {!forecast && <>
            <div><label className="label" htmlFor="ag-hora">Horário</label><input id="ag-hora" type="time" step={300} className="input" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} /></div>
            <div><label className="label" htmlFor="ag-dur">Duração</label><NumberInput id="ag-dur" integer value={d.durationMin} onValue={(v) => setD({ ...d, durationMin: v ?? 60 })} aria-label="Duração (min)" /></div>
          </>}
        </div>
        {forecast && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs"><span className="text-slate-500">Daqui a</span>
            {[30, 45, 60, 90].map((n) => <button key={n} type="button" className={`chip ${d.date === addDays(base, n) ? "!bg-violet-500 !text-white" : ""}`} onClick={() => setD({ ...d, date: addDays(base, n) })}>{n} dias</button>)}
            <span className="text-slate-400">{baseDate ? "da consulta" : ""}</span>
          </div>
        )}
        {!forecast && kind === "consulta" && (
          <div className="flex gap-2 text-sm">{[["presencial", "Presencial"], ["online", "Online"]].map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="radio" name="ag-mod" checked={d.modality === k} onChange={() => setD({ ...d, modality: k })} /> {l}</label>)}</div>
        )}
        <div>
          <span className="label">Situação</span>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS[forecast ? "previsao" : "horario"].map(([k, l]) => <button key={k} type="button" aria-pressed={d.status === k} className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${d.status === k ? "border-navy-900 bg-navy-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} onClick={() => setD({ ...d, status: k })}>{l}</button>)}
          </div>
        </div>
        {kind !== "livre" && <div><label className="label" htmlFor="ag-obs">Observação</label><textarea id="ag-obs" className="input" rows={2} placeholder={forecast ? "Ex.: mandar mensagem na semana" : "Opcional"} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></div>}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {d.id ? <button className="btn-danger" type="button" onClick={() => confirm({ title: "Remover este agendamento?", danger: true, confirmLabel: "Remover", message: "Ele sai da agenda. Se a ideia é só registrar que o paciente desmarcou, use a situação “Cancelada” (fica riscado na agenda).", onConfirm: async () => { await api(`/appointments/${d.id}`, { method: "DELETE" }); onSaved(); } })}><Trash2 size={14} /> Remover</button> : <span />}
          <div className="flex gap-2"><button className="btn" type="button" onClick={onClose}>Cancelar</button><button className="btn-primary" type="button" disabled={busy} onClick={save}>{busy ? "Salvando…" : d.id ? "Salvar" : "Agendar"}</button></div>
        </div>
      </div>
    </div>
  );
}

export function draftFrom(r: { a: { id: string; kind: Kind; patientId: string | null; notes: string | null; startsAt: string; endsAt: string; modality: string; status: Status } ; patientName: string | null }): Draft {
  const s = new Date(r.a.startsAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    id: r.a.id, kind: r.a.kind, patientId: r.a.patientId, patientName: r.patientName, notes: r.a.notes ?? "",
    date: `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`, time: `${pad(s.getHours())}:${pad(s.getMinutes())}`,
    durationMin: Math.max(5, Math.round((new Date(r.a.endsAt).getTime() - s.getTime()) / 60000)) || 60, modality: r.a.modality, status: r.a.status,
  };
}
export const newDraft = (over: Partial<Draft> = {}): Draft => ({ kind: "consulta", patientId: null, notes: "", date: new Date().toISOString().slice(0, 10), time: "09:00", durationMin: 60, modality: "presencial", status: "agendada", ...over });
