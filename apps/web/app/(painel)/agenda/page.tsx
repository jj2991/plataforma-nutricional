"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";

type View = "dia" | "semana" | "mes";
interface Row { a: { id: string; patientId: string | null; kind: string; startsAt: string; endsAt: string; status: string; modality: string; videoRoom: string | null }; patientName: string | null }
const startOf = (d: Date, v: View) => { const x = new Date(d); x.setHours(0, 0, 0, 0); if (v === "semana") x.setDate(x.getDate() - x.getDay()); if (v === "mes") x.setDate(1); return x; };
const add = (d: Date, v: View, n: number) => { const x = new Date(d); if (v === "dia") x.setDate(x.getDate() + n); if (v === "semana") x.setDate(x.getDate() + 7 * n); if (v === "mes") x.setMonth(x.getMonth() + n); return x; };

export default function Agenda() {
  const [view, setView] = useState<View>("semana");
  const [ref, setRef] = useState(new Date());
  const [rows, setRows] = useState<Row[]>([]);
  const [patients, setPatients] = useState<{ id: string; fullName: string }[]>([]);
  const [f, setF] = useState({ patientId: "", kind: "consulta", date: new Date().toISOString().slice(0, 10), time: "09:00", durationMin: "60", modality: "presencial" });
  const [err, setErr] = useState("");
  const from = useMemo(() => startOf(ref, view), [ref, view]);
  const to = useMemo(() => add(from, view, 1), [from, view]);
  const load = () => api<Row[]>(`/appointments?from=${from.toISOString()}&to=${to.toISOString()}`).then(setRows);
  useEffect(() => { load(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api("/patients").then(setPatients); }, []);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    try { await api("/appointments", { body: { patientId: f.kind === "bloqueio" ? null : f.patientId || null, kind: f.kind, startsAt: new Date(`${f.date}T${f.time}:00`).toISOString(), durationMin: Number(f.durationMin), modality: f.modality } }); load(); }
    catch (e) { setErr((e as Error).message); }
  }
  const days = useMemo(() => { const out: Date[] = []; for (let d = new Date(from); d < to; d.setDate(d.getDate() + 1)) out.push(new Date(d)); return out; }, [from, to]);
  return (
    <div className="mx-auto max-w-6xl space-y-3 p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">Agenda</h1>
        {(["dia", "semana", "mes"] as View[]).map((v) => <button key={v} className={view === v ? "btn-primary" : "btn"} onClick={() => setView(v)}>{v === "mes" ? "Mês" : v[0].toUpperCase() + v.slice(1)}</button>)}
        <button className="btn" onClick={() => setRef(add(ref, view, -1))}>‹</button><button className="btn" onClick={() => setRef(new Date())}>Hoje</button><button className="btn" onClick={() => setRef(add(ref, view, 1))}>›</button>
      </div>
      <form onSubmit={create} className="card flex flex-wrap items-end gap-2 p-3 text-sm">
        <select className="input w-auto" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Tipo"><option value="consulta">Consulta</option><option value="retorno">Retorno</option><option value="bloqueio">Bloqueio</option></select>
        {f.kind !== "bloqueio" && <select className="input w-56" value={f.patientId} onChange={(e) => setF({ ...f, patientId: e.target.value })} aria-label="Paciente"><option value="">Paciente…</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</select>}
        <input type="date" className="input w-auto" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-label="Data" />
        <input type="time" className="input w-auto" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label="Horário" />
        <input className="input w-20" value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} aria-label="Duração (min)" />
        <select className="input w-auto" value={f.modality} onChange={(e) => setF({ ...f, modality: e.target.value })} aria-label="Modalidade"><option value="presencial">Presencial</option><option value="online">Online</option></select>
        <button className="btn-primary">Agendar</button>{err && <span className="text-red-700">{err}</span>}
      </form>
      <div className={`grid gap-2 ${view === "dia" ? "grid-cols-1" : view === "semana" ? "md:grid-cols-7" : "grid-cols-2 md:grid-cols-7"}`}>
        {days.map((d) => {
          const items = rows.filter((r) => new Date(r.a.startsAt).toDateString() === d.toDateString());
          return (
            <div key={d.toISOString()} className="card min-h-24 p-2">
              <div className="text-xs font-semibold text-slate-500">{d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}</div>
              {items.map((r) => (
                <div key={r.a.id} className={`mt-1 rounded px-1.5 py-1 text-xs ${r.a.kind === "bloqueio" ? "bg-slate-200" : r.a.status === "cancelada" ? "bg-red-50 line-through" : "bg-brand-50"}`}>
                  <b>{new Date(r.a.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b> {r.patientName ?? "Bloqueio"} <span className="text-slate-500">{r.a.status}{r.a.modality === "online" ? " · online" : ""}</span>
                  {r.a.kind !== "bloqueio" && <div className="flex gap-1">{["confirmada", "realizada", "cancelada", "faltou"].map((s) => <button key={s} className="underline" onClick={async () => { await api(`/appointments/${r.a.id}/status`, { body: { status: s } }); load(); }}>{s}</button>)}</div>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">Lembretes por e-mail/WhatsApp e sincronização com Google Agenda dependem de credenciais (ver Configurações › Integrações).</p>
    </div>
  );
}
