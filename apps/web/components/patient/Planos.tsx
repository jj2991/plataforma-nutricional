"use client";
/** Plano alimentar: linha do tempo das versões publicadas; "Nova dieta" abre as formas de começar. */
import { useEffect, useState } from "react";
import { Copy, FileText, LayoutTemplate, PencilRuler, Plus } from "lucide-react";
import { fmt, referenceOption, sortSlots, type PlanDocument, type Totals } from "@porcao/core";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";
import { Timeline } from "./Timeline";
import { DietView, type DietDay } from "./views";

interface Version { id: string; planId: string; versionNumber: number; publishedAt: string; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> }
interface Plan { id: string; name: string; status: string; createdAt: string; draftSavedAt: string }

const days = (v: Version): DietDay[] => v.document.days.map((day) => {
  const t = v.totalsByDay[day.id];
  return { name: day.name, kcal: t?.energy_kcal?.value ?? null, protein: t?.protein_g?.value ?? null, carb: t?.carbohydrate_g?.value ?? null, fat: t?.lipids_g?.value ?? null,
    meals: sortSlots(day.slots).map((s) => ({ time: s.time, label: s.label, main: referenceOption(s)?.name ?? "—", alternatives: s.options.length - 1 })) };
});

export function Planos({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [dayTemplates, setDT] = useState<{ id: string; name: string }[]>([]);
  const [adding, setAdding] = useState(!!newOn);
  const load = () => { api(`/patients/${patient.id}/plans`).then(setPlans); api<Version[]>(`/patients/${patient.id}/versions`).then((v) => { setVersions(v); if (!v.length) setAdding(true); }); api("/day-templates").then(setDT); };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const q = newOn ? `?vigencia=${newOn}` : "";
  async function create(from?: { planVersionId?: string; dayTemplateId?: string }) {
    const name = prompt("Nome do plano:", "Plano alimentar") ?? "";
    if (!name) return;
    const p = await api(`/patients/${patient.id}/plans`, { body: { name, from } });
    window.location.href = `/pacientes/${patient.id}/dieta/${p.id}${q}`;
  }
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? "Plano alimentar";
  const form = (
    <div className="card space-y-3 p-4" data-testid="nova-dieta">
      <p className="text-sm text-slate-600">Como quer começar?{newOn && <> Ao publicar, a dieta vale a partir de <b>{new Date(newOn + "T12:00").toLocaleDateString("pt-BR")}</b> e entra na consulta desse dia.</>}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => create()}><Plus size={16} /> Montar nova dieta</button>
        {versions?.[0] && <button className="btn" onClick={() => create({ planVersionId: versions[0].id })}><Copy size={16} /> Copiar plano anterior (v{versions[0].versionNumber})</button>}
        {dayTemplates.length > 0 && <label className="flex items-center gap-1.5"><LayoutTemplate size={16} className="text-slate-500" /><select className="input w-auto" aria-label="A partir de modelo" value="" onChange={(e) => e.target.value && create({ dayTemplateId: e.target.value })}><option value="">A partir de modelo…</option>{dayTemplates.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
      </div>
      {plans.length > 0 && (
        <div className="border-t border-navy-900/[0.06] pt-2">
          <div className="label">Ou continue uma montagem</div>
          <ul className="space-y-1">{plans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="plan-row">
              <span><b>{p.name}</b> <span className="chip">{p.status}</span> <span className="text-xs text-slate-500">rascunho salvo em {new Date(p.draftSavedAt).toLocaleString("pt-BR")}</span></span>
              <a className="btn" href={`/pacientes/${patient.id}/dieta/${p.id}${q}`}><PencilRuler size={14} /> Abrir montagem</a>
            </li>
          ))}</ul>
        </div>
      )}
    </div>
  );
  return (
    <Timeline title="Plano alimentar" newLabel="Nova dieta" adding={adding} setAdding={setAdding} form={form} testId="linha-planos"
      empty="Nenhuma dieta publicada ainda."
      items={versions?.map((v) => {
        const ds = days(v);
        return {
          key: v.id, date: v.validFrom, title: `${planName(v.planId)} · versão ${v.versionNumber}`,
          chips: <>{ds.map((d) => <span key={d.name} className="chip">{d.name}: {fmt(d.kcal)} kcal</span>)}<span className="chip bg-brand-50 text-brand-800">enviada ao paciente</span></>,
          body: <>
            <p className="mb-2 text-xs text-slate-500">Publicada em {new Date(v.publishedAt).toLocaleString("pt-BR")} · vale a partir de {new Date(v.validFrom + "T12:00").toLocaleDateString("pt-BR")}. Versões publicadas não são apagadas: o paciente já recebeu.</p>
            <DietView days={ds} />
          </>,
          actions: <><a className="btn" href={`/api/pdf/${v.id}`} target="_blank" rel="noreferrer"><FileText size={14} /> PDF</a><a className="btn" href={`/pacientes/${patient.id}/dieta/${v.planId}`} title="Abre a montagem; ao publicar, o paciente recebe a nova versão"><PencilRuler size={14} /> Editar plano</a></>,
        };
      }) ?? null}
    />
  );
}
