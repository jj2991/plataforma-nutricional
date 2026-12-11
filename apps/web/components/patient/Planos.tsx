"use client";
/**
 * Plano alimentar: um cartão por plano (como as outras abas). Ao clicar abre um resumo breve e as ações
 * Editar, PDF (ver/salvar), Enviar (e-mail/WhatsApp), Duplicar e Excluir (exclusão lógica).
 */
import { useEffect, useState } from "react";
import { Copy, Download, Eye, LayoutTemplate, PencilRuler, Plus, Send, Trash2 } from "lucide-react";
import { computeDay, fmt, referenceOption, sortSlots, type PlanDocument, type Totals } from "@porcao/core";
import { api } from "@/lib/api-client";
import { useConfirm } from "../ConfirmDialog";
import type { PatientInfo } from "./PatientChart";
import { Timeline } from "./Timeline";
import { DietView, type DietDay } from "./views";
import { SendPlanDialog } from "./SendPlanDialog";

interface Version { id: string; planId: string; versionNumber: number; publishedAt: string; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals>; sourceDraftRevision: number }
export interface PlanRow { id: string; name: string; status: string; createdAt: string; draftSavedAt: string; draftRevision: number; draft: PlanDocument }

const toDays = (doc: PlanDocument, totals: Record<string, Totals>): DietDay[] => doc.days.map((day, i) => {
  const t = totals[day.id] ?? computeDay(day);
  return { name: day.name.trim() || (doc.days.length > 1 ? `Cardápio ${i + 1}` : "Cardápio"), kcal: t?.energy_kcal?.value ?? null, protein: t?.protein_g?.value ?? null, carb: t?.carbohydrate_g?.value ?? null, fat: t?.lipids_g?.value ?? null,
    meals: sortSlots(day.slots).map((s) => ({ time: s.time, label: s.label, main: referenceOption(s)?.name ?? "—", alternatives: Math.max(0, s.options.length - 1) })) };
});

export function Planos({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [dayTemplates, setDT] = useState<{ id: string; name: string }[]>([]);
  const [adding, setAdding] = useState(!!newOn);
  const [sending, setSending] = useState<PlanRow | null>(null);
  const [toast, setToast] = useState("");
  const { confirm, dialog } = useConfirm();
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2500); };
  const load = () => Promise.all([api<PlanRow[]>(`/patients/${patient.id}/plans`), api<Version[]>(`/patients/${patient.id}/versions`)]).then(([p, v]) => { setPlans(p); setVersions(v); if (!p.length) setAdding(true); });
  useEffect(() => { load(); api("/day-templates").then(setDT).catch(() => setDT([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const q = newOn ? `?vigencia=${newOn}` : "";
  const latest = (planId: string) => versions.filter((v) => v.planId === planId).sort((a, b) => b.versionNumber - a.versionNumber)[0];

  async function create(from?: { planVersionId?: string; dayTemplateId?: string }) {
    const name = prompt("Nome do plano:", "Plano alimentar") ?? "";
    if (!name) return;
    const p = await api(`/patients/${patient.id}/plans`, { body: { name, from } });
    window.location.href = `/pacientes/${patient.id}/dieta/${p.id}${q}`;
  }
  async function duplicate(p: PlanRow) {
    await api(`/patients/${patient.id}/plans`, { body: { name: `${p.name} (cópia)`, from: { planId: p.id } } });
    await load();
    flash(`“${p.name} (cópia)” criado. Abra para editar.`);
  }
  function remove(p: PlanRow) {
    const v = latest(p.id);
    confirm({
      title: `Excluir “${p.name}”?`, danger: true, confirmLabel: "Excluir plano",
      message: v ? <>O plano sai desta lista e deixa de aparecer no app do paciente. As versões já enviadas ficam guardadas no histórico (nada é apagado de vez).</> : <>O rascunho sai desta lista.</>,
      onConfirm: async () => { await api(`/plans/${p.id}`, { method: "DELETE" }); await load(); flash("Plano excluído"); },
    });
  }

  const latestVersion = versions[0];
  const form = (
    <div className="card space-y-3 p-4" data-testid="nova-dieta">
      <p className="text-sm text-slate-600">Como quer começar?{newOn && <> Ao publicar, a dieta vale a partir de <b>{new Date(newOn + "T12:00").toLocaleDateString("pt-BR")}</b> e entra na consulta desse dia.</>}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => create()}><Plus size={16} /> Montar nova dieta</button>
        {latestVersion && <button className="btn" onClick={() => create({ planVersionId: latestVersion.id })}><Copy size={16} /> Copiar plano anterior</button>}
        {dayTemplates.length > 0 && <label className="flex items-center gap-1.5"><LayoutTemplate size={16} className="text-slate-500" /><select className="input w-auto" aria-label="A partir de cardápio salvo" value="" onChange={(e) => e.target.value && create({ dayTemplateId: e.target.value })}><option value="">A partir de cardápio salvo…</option>{dayTemplates.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
      </div>
    </div>
  );

  return (
    <>
      {dialog}
      {sending && <SendPlanDialog patient={patient} plan={sending} version={latest(sending.id) ?? null} onClose={() => setSending(null)} onPublished={load} />}
      <Timeline title="Plano alimentar" newLabel="Nova dieta" adding={adding} setAdding={setAdding} form={form} testId="linha-planos"
        empty="Nenhum plano alimentar ainda."
        items={plans?.map((p) => {
          const v = latest(p.id);
          const doc = v?.document ?? p.draft;
          const ds = toDays(doc, v?.totalsByDay ?? {});
          const pending = v ? p.draftRevision > v.sourceDraftRevision : false;
          return {
            key: p.id, date: v?.validFrom ?? p.createdAt, title: p.name, testId: "plano",
            chips: <>
              {v ? <span className="chip bg-brand-50 text-brand-800">enviado ao paciente · versão {v.versionNumber}</span> : <span className="chip bg-amber-50 text-amber-800">em montagem</span>}
              {pending && <span className="chip bg-amber-50 text-amber-800">alterações não salvas para o paciente</span>}
              {ds.map((d) => <span key={d.name} className="chip num">{ds.length > 1 ? `${d.name}: ` : ""}{fmt(d.kcal)} kcal</span>)}
            </>,
            body: <>
              <p className="mb-2 text-xs text-slate-500">
                {v ? <>Salvo em {new Date(v.publishedAt).toLocaleString("pt-BR")} · vale a partir de {new Date(v.validFrom + "T12:00").toLocaleDateString("pt-BR")}.</> : <>Em montagem (alterações guardadas em {new Date(p.draftSavedAt).toLocaleString("pt-BR")}). Ainda não foi salvo para o paciente: use “Salvar” na montagem.</>}
                {pending && <> Há alterações feitas depois do último “Salvar”: o PDF enviado e o app mostram a versão {v!.versionNumber}.</>}
              </p>
              {ds.length ? <DietView days={ds} /> : <p className="text-sm text-slate-500">Nenhuma refeição montada ainda.</p>}
            </>,
            actions: <>
              <a className="btn" href={`/pacientes/${patient.id}/dieta/${p.id}${q}`} data-action="editar"><PencilRuler size={14} /> Editar</a>
              <a className="btn" href={`/api/pdf/plano/${p.id}`} target="_blank" rel="noreferrer" data-action="ver-pdf"><Eye size={14} /> Ver PDF</a>
              <a className="btn" href={`/api/pdf/plano/${p.id}?baixar=1`} data-action="salvar-pdf"><Download size={14} /> Salvar PDF</a>
              <button className="btn" onClick={() => setSending(p)} data-action="enviar"><Send size={14} /> Enviar</button>
              <button className="btn" onClick={() => duplicate(p)} data-action="duplicar"><Copy size={14} /> Duplicar</button>
              <button className="btn text-red-700" onClick={() => remove(p)} data-action="excluir"><Trash2 size={14} /> Excluir</button>
            </>,
          };
        }) ?? null}
      />
      {toast && <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-navy-900 px-4 py-2 text-sm text-white shadow-lg lg:bottom-6" role="status">{toast}</div>}
    </>
  );
}
