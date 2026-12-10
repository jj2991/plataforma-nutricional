"use client";
/** Configurações › Locais de atendimento: consultório, academia, clube… O local aparece no cadastro do paciente e filtra a lista de Pacientes. */
import { useEffect, useState } from "react";
import { Check, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { useConfirm } from "@/components/ConfirmDialog";

export interface ServiceLocation { id: string; name: string; patients: number }

export function LocationsConfig() {
  const [rows, setRows] = useState<ServiceLocation[] | null>(null);
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState("");
  const { confirm, dialog } = useConfirm();
  const load = () => api<ServiceLocation[]>("/settings/locations").then(setRows);
  useEffect(() => { load(); }, []);

  async function run(fn: () => Promise<unknown>) {
    setErr("");
    try { await fn(); await load(); return true; } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível salvar"); return false; }
  }
  const add = async (e: React.FormEvent) => { e.preventDefault(); if (await run(() => api("/settings/locations", { body: { name } }))) setName(""); };
  const rename = async () => { if (edit && await run(() => api(`/settings/locations/${edit.id}`, { method: "PUT", body: { name: edit.name } }))) setEdit(null); };

  return (
    <section className="card space-y-3 p-4" data-testid="config-locais">
      <div>
        <h2 className="text-sm font-semibold">Locais de atendimento</h2>
        <p className="text-xs text-slate-500">Onde você atende (consultório, academia, clube…). O local é escolhido no cadastro do paciente e serve de filtro em Pacientes.</p>
      </div>
      <ul className="divide-y divide-navy-900/[0.06]">
        {rows?.map((l) => (
          <li key={l.id} className="flex items-center gap-2 py-2 text-sm">
            <MapPin size={15} className="shrink-0 text-slate-400" />
            {edit?.id === l.id ? (
              <>
                <input className="input flex-1" aria-label="Nome do local" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") rename(); if (e.key === "Escape") setEdit(null); }} />
                <button className="rounded-full p-1.5 text-ok hover:bg-green-50" aria-label="Salvar nome" onClick={rename}><Check size={15} /></button>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Cancelar" onClick={() => setEdit(null)}><X size={15} /></button>
              </>
            ) : (
              <>
                <span className="flex-1 font-medium">{l.name}</span>
                <span className="text-xs text-slate-500">{l.patients === 1 ? "1 paciente" : `${l.patients} pacientes`}</span>
                <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Renomear ${l.name}`} onClick={() => setEdit({ id: l.id, name: l.name })}><Pencil size={14} /></button>
                <button className="rounded-full p-1.5 text-red-600 hover:bg-red-50" aria-label={`Excluir ${l.name}`} onClick={() => confirm({
                  title: `Excluir “${l.name}”?`, danger: true, confirmLabel: "Excluir",
                  message: l.patients ? `${l.patients === 1 ? "1 paciente fica" : `${l.patients} pacientes ficam`} sem local de atendimento. Nenhum dado do paciente é apagado.` : "O local sai da lista.",
                  onConfirm: async () => { await api(`/settings/locations/${l.id}`, { method: "DELETE" }); await load(); },
                })}><Trash2 size={14} /></button>
              </>
            )}
          </li>
        ))}
        {rows && !rows.length && <li className="py-2 text-sm text-slate-500">Nenhum local cadastrado.</li>}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <input className="input flex-1" placeholder="Ex.: Consultório Centro" aria-label="Novo local de atendimento" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary flex items-center gap-1" disabled={name.trim().length < 2}><Plus size={15} /> Adicionar</button>
      </form>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {dialog}
    </section>
  );
}
