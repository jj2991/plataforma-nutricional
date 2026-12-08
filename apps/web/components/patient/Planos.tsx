"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

export function Planos({ patient }: { patient: PatientInfo }) {
  const [plans, setPlans] = useState<{ id: string; name: string; status: string; createdAt: string; draftSavedAt: string }[]>([]);
  const [versions, setVersions] = useState<{ id: string; planId: string; versionNumber: number; publishedAt: string; validFrom: string }[]>([]);
  const [dayTemplates, setDT] = useState<{ id: string; name: string }[]>([]);
  const load = () => { api(`/patients/${patient.id}/plans`).then(setPlans); api(`/patients/${patient.id}/versions`).then(setVersions); api("/day-templates").then(setDT); };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function create(from?: { planVersionId?: string; dayTemplateId?: string }) {
    const name = prompt("Nome do plano:", "Plano alimentar") ?? "";
    if (!name) return;
    const p = await api(`/patients/${patient.id}/plans`, { body: { name, from } });
    window.location.href = `/pacientes/${patient.id}/dieta/${p.id}`;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => create()}>Montar nova dieta</button>
        {versions[0] && <button className="btn" onClick={() => create({ planVersionId: versions[0].id })}>Copiar plano anterior</button>}
        {dayTemplates.length > 0 && <select className="input w-auto" value="" onChange={(e) => e.target.value && create({ dayTemplateId: e.target.value })}><option value="">A partir de modelo…</option>{dayTemplates.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
      </div>
      {plans.map((p) => (
        <div key={p.id} className="card p-3" data-testid="plan-row">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><b>{p.name}</b> <span className="chip">{p.status}</span><div className="text-xs text-slate-500">Rascunho salvo em {new Date(p.draftSavedAt).toLocaleString("pt-BR")}</div></div>
            <a className="btn" href={`/pacientes/${patient.id}/dieta/${p.id}`}>Abrir montagem</a>
          </div>
          <ul className="mt-2 text-sm">
            {versions.filter((v) => v.planId === p.id).map((v) => (
              <li key={v.id} className="flex justify-between border-t border-navy-900/[0.06] py-1"><span>Versão {v.versionNumber} · publicada {new Date(v.publishedAt).toLocaleString("pt-BR")} · vigente desde {new Date(v.validFrom + "T12:00").toLocaleDateString("pt-BR")}</span><a className="btn-ghost" href={`/api/pdf/${v.id}`} target="_blank">PDF</a></li>
            ))}
          </ul>
        </div>
      ))}
      {!plans.length && <p className="text-sm text-slate-500">Nenhum plano ainda.</p>}
    </div>
  );
}
