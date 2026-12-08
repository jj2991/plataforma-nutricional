"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

const KINDS = [["consulta", "Consulta"], ["retorno", "Retorno"], ["nota", "Nota"], ["recordatorio24h", "Recordatório 24 h"], ["habitos", "Hábitos"], ["exame", "Exame"], ["orientacao", "Orientação"]] as const;

export function Prontuario({ patient }: { patient: PatientInfo }) {
  const [rows, setRows] = useState<{ id: string; kind: string; title: string; content: string; private: boolean; occurredAt: string }[]>([]);
  const [f, setF] = useState({ kind: "consulta", title: "", content: "", private: true });
  const load = () => api(`/patients/${patient.id}/records`).then(setRows);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <form className="card space-y-2 p-4" onSubmit={async (e) => { e.preventDefault(); await api(`/patients/${patient.id}/records`, { body: f }); setF({ ...f, title: "", content: "" }); load(); }}>
        <h3 className="text-sm font-semibold">Novo registro</h3>
        <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Tipo">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className="input" placeholder="Título" aria-label="Título" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <textarea className="input" rows={f.kind === "recordatorio24h" ? 8 : 4} placeholder={f.kind === "recordatorio24h" ? "Horário — alimento — quantidade…" : "Anotações"} aria-label="Conteúdo" value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.private} onChange={(e) => setF({ ...f, private: e.target.checked })} /> Nota privada (o paciente não vê)</label>
        <button className="btn-primary">Registrar</button>
      </form>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Linha do tempo</h3>
        {rows.map((r) => (
          <div key={r.id} className="card p-3 text-sm">
            <div className="flex justify-between"><b>{r.title}</b><span className="text-xs text-slate-500">{new Date(r.occurredAt).toLocaleString("pt-BR")}</span></div>
            <div className="flex gap-1"><span className="chip">{r.kind}</span>{r.private ? <span className="chip">privada</span> : <span className="chip bg-brand-50 text-brand-800">compartilhada</span>}</div>
            {r.content && <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.content}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
