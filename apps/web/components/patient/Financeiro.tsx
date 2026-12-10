"use client";
/**
 * Aba Financeiro do paciente: lançamentos (consulta, pacote…), com editar, excluir e recibo.
 * São os mesmos lançamentos do menu Financeiro, filtrados por paciente.
 */
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api, clearApiCache } from "@/lib/api-client";
import { useConfirm } from "../ConfirmDialog";
import { brl, cpfLabel, EntryForm, entryBody, EntryRow, ReceiptDialog, useProfessionalMissing, type Entry, type Totals } from "../finance/shared";
import type { PatientInfo } from "./PatientChart";

interface Report { cpfMasked: string | null; total: Totals; entries: Entry[] }

export function Financeiro({ patient }: { patient: PatientInfo }) {
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Entry | null>(null);
  const { confirm, dialog } = useConfirm();
  const proMissing = useProfessionalMissing();
  const load = () => api<Report>(`/patients/${patient.id}/finance`).then(setR).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="card p-4 text-sm">{err}</p>;
  if (!r) return <p className="p-4 text-sm text-slate-500">Carregando…</p>;
  return (
    <div className="space-y-3" data-testid="financeiro-paciente">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Financeiro</h2>
          <p className="text-xs text-slate-500">{patient.fullName} · <span data-testid="cpf-paciente" className={r.cpfMasked ? "" : "text-amber-700"}>{cpfLabel(r.cpfMasked)}</span></p>
        </div>
        {!adding && <button className="btn-primary" onClick={() => { setAdding(true); setEditing(null); }}><Plus size={14} /> Novo lançamento</button>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {([["Total lançado", r.total.receitasCents, "fin-total"], ["Recebido", r.total.recebidoCents, "fin-recebido"], ["A receber", r.total.aReceberCents, "fin-aberto"]] as const).map(([l, v, id]) => (
          <div key={l} className="card p-3" data-testid={id}><div className="text-xs font-semibold text-slate-500">{l}</div><div className={`num text-lg font-bold ${l === "A receber" && v > 0 ? "text-over" : ""}`}>{brl(v)}</div></div>
        ))}
      </div>
      {adding && <EntryForm patient={patient} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {r.entries.length === 0 && !adding && <p className="card p-4 text-sm text-slate-500">Nenhum lançamento para este paciente. Clique em “Novo lançamento” para registrar uma consulta ou um pacote.</p>}
      {r.entries.length > 0 && (
        <div className="card divide-y divide-navy-900/[0.06]">
          {r.entries.map((e) => editing === e.id
            ? <div key={e.id} className="p-2"><EntryForm patient={patient} entry={e} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} /></div>
            : <EntryRow key={e.id} e={e}
                onEdit={() => { setEditing(e.id); setAdding(false); }}
                onReceipt={() => setReceipt(e)}
                onMarkPaid={async () => { await api(`/finance/entries/${e.id}`, { method: "PUT", body: entryBody(e, { paid: true }) }); load(); }}
                onDelete={() => confirm({
                  title: `Excluir “${e.description}”?`, danger: true, confirmLabel: "Excluir",
                  message: <>O lançamento de <b>{brl(e.amountCents)}</b> em {e.entryDate.split("-").reverse().join("/")} sai do financeiro do paciente e dos totais do consultório.</>,
                  onConfirm: async () => { await api(`/finance/entries/${e.id}`, { method: "DELETE" }); await load(); },
                })} />)}
        </div>
      )}
      {receipt && <ReceiptDialog e={receipt} professionalMissing={proMissing} onClose={() => { setReceipt(null); clearApiCache(); load(); }} />}
      {dialog}
    </div>
  );
}
