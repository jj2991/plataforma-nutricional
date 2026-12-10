"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";

export function PatientSearch({ showArchivedToggle = false }: { showArchivedToggle?: boolean }) {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [rows, setRows] = useState<{ id: string; fullName: string; age: number; mobile: string; email: string; hasAccount: boolean }[]>([]);
  useEffect(() => { const t = setTimeout(() => api(`/patients?q=${encodeURIComponent(q)}${archived ? "&archived=1" : ""}`).then(setRows), 150); return () => clearTimeout(t); }, [q, archived]);
  return (
    <div className="card p-3">
      <div className="flex gap-2">
        <input className="input" placeholder="Buscar paciente por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar paciente" />
        {showArchivedToggle && <label className="flex items-center gap-1 whitespace-nowrap text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Arquivados</label>}
      </div>
      <ul className="mt-2 divide-y divide-navy-900/[0.06]">
        {rows.slice(0, 50).map((p) => (
          <li key={p.id}><Link href={`/pacientes/${p.id}`} className="flex flex-col gap-0.5 px-1 py-2 text-sm hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:gap-3"><span className="font-medium">{p.fullName}</span><span className="shrink-0 text-xs text-slate-500">{[p.age != null ? `${p.age} anos` : null, p.mobile].filter(Boolean).join(" · ")}{p.hasAccount ? " · app ativo" : ""}</span></Link></li>
        ))}
        {!rows.length && <li className="py-2 text-sm text-slate-500">Nenhum paciente.</li>}
      </ul>
    </div>
  );
}
