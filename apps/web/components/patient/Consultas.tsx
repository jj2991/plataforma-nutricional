"use client";
/** Aba Resumo: um cartão por data com o resumo de cada passo (anamnese, avaliação física, gasto energético e plano alimentar). */
import { useEffect, useState } from "react";
import { CalendarCheck, CalendarHeart, ClipboardList, FileText, NotebookText, Pencil, Plus, Ruler, Target, Trash2, UtensilsCrossed } from "lucide-react";
import { fmt, type Anamnesis } from "@porcao/core";
import { api } from "@/lib/api-client";
import { useConfirm } from "../ConfirmDialog";
import type { PatientInfo } from "./PatientChart";
import { Section, Timeline } from "./Timeline";
import { AnamneseResumo, AvaliacaoResumo, GastoResumo, PlanoResumo, sign, type AssessmentSummaryData, type CompositionData, type DietDay, type TargetSummaryData } from "./views";

const KIND_LABEL: Record<string, string> = { consulta: "Consulta", retorno: "Retorno", evolucao: "Evolução", nota: "Nota", recordatorio24h: "Recordatório 24 h", habitos: "Hábitos", exame: "Exame", orientacao: "Orientação", questionario: "Questionário", anexo: "Anexo" };

export interface Consultation {
  id: string; date: string; title: string; summary: string; private: boolean;
  appointment: { kind: string; status: string; modality: string; startsAt: string } | null;
  notes: { id: string; kind: string; title: string; content: string; private: boolean }[];
  anamnesis: { id: string; changeNote: string | null; data: Anamnesis } | null;
  assessment: (AssessmentSummaryData & { id: string; composition: CompositionData | null }) | null;
  target: (TargetSummaryData & { id: string; activityLevel: string | null }) | null;
  diet: { id: string; planId: string; versionNumber: number; validFrom: string; days: DietDay[] } | null;
}
export type GoTo = (tab: string, newOn?: string) => void;

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBR = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("pt-BR");

function ConsultaForm({ initial, onSave, onCancel, submit }: { initial: { date: string; title: string; summary: string; private: boolean }; onSave: (v: typeof initial) => Promise<void>; onCancel?: () => void; submit: string }) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  return (
    <form className="card grid gap-2 p-4 md:grid-cols-[170px_1fr]" data-testid="form-consulta" onSubmit={async (e) => { e.preventDefault(); setErr(""); try { await onSave(f); } catch (x) { setErr((x as Error).message); } }}>
      <div><label className="label" htmlFor="cs-date">Data</label><input id="cs-date" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></div>
      <div><label className="label" htmlFor="cs-title">Título</label><input id="cs-title" className="input" value={f.title} placeholder="Ex.: Consulta inicial, Retorno 3" onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div className="md:col-span-2"><label className="label" htmlFor="cs-summary">Resumo da consulta</label><textarea id="cs-summary" className="input" rows={4} placeholder="O que foi conversado, condutas, combinados…" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></div>
      <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.private} onChange={(e) => setF({ ...f, private: e.target.checked })} /> Resumo privado (o paciente não vê)</label>
        <div className="flex gap-2">{onCancel && <button type="button" className="btn" onClick={onCancel}>Cancelar</button>}<button className="btn-primary">{submit}</button></div>
      </div>
      {err && <p className="text-sm text-red-600 md:col-span-2">{err}</p>}
      {!onCancel && <p className="text-[11px] text-slate-500 md:col-span-2">Depois de criar, adicione anamnese, avaliação física, gasto energético e plano alimentar direto no cartão da consulta. Tudo registrado nesse dia entra nela.</p>}
    </form>
  );
}

export function Consultas({ patient, go, onForecast }: { patient: PatientInfo; go: GoTo; onForecast: (consultDate: string) => void }) {
  const [items, setItems] = useState<Consultation[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const load = () => api<Consultation[]>(`/patients/${patient.id}/consultations`).then(setItems);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (tab: string, label: string, date: string) => <button className="btn-ghost" onClick={() => go(tab, date)}><Plus size={14} /> {label}</button>;
  const missing = (icon: React.ReactNode, title: string, tab: string, label: string, date: string) => (
    <Section icon={icon} title={title}><div className="flex items-center justify-between gap-2 text-sm text-slate-500"><span>Nada registrado nesta consulta.</span>{add(tab, label, date)}</div></Section>
  );

  return (
    <>
      {dialog}
      <Timeline
        title="Resumo" newLabel="Nova consulta" adding={adding} setAdding={setAdding} testId="linha-do-tempo"
        form={<ConsultaForm initial={{ date: hoje(), title: "", summary: "", private: true }} submit="Criar consulta" onSave={async (v) => { await api(`/patients/${patient.id}/consultations`, { body: v }); setAdding(false); await load(); }} />}
        empty="Nenhuma consulta registrada ainda. Clique em “Nova consulta” para começar."
        items={items?.map((c) => ({
          key: c.id, date: c.date, title: c.title, testId: "consulta",
          chips: <>
            {c.assessment?.weightKg != null && <span className="chip"><Ruler size={12} className="mr-1" />{fmt(c.assessment.weightKg, 1)} kg{c.assessment.delta?.weightKg != null ? ` (${sign(c.assessment.delta.weightKg)})` : ""}</span>}
            {c.assessment?.fatPct != null && <span className="chip">{fmt(c.assessment.fatPct, 1)}% gordura</span>}
            {c.target && <span className="chip"><Target size={12} className="mr-1" />{fmt(c.target.targetKcal)} kcal</span>}
            {c.diet && <span className="chip bg-brand-50 text-brand-800"><UtensilsCrossed size={12} className="mr-1" />Dieta v{c.diet.versionNumber}</span>}
            {c.anamnesis && <span className="chip"><NotebookText size={12} className="mr-1" />Anamnese</span>}
          </>,
          body: editing === c.id ? (
            <ConsultaForm initial={{ date: c.date, title: c.title, summary: c.summary, private: c.private }} submit="Salvar alterações" onCancel={() => setEditing(null)}
              onSave={async (v) => { await api(`/consultations/${c.id}`, { method: "PUT", body: v }); setEditing(null); await load(); }} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
              <Section icon={<CalendarCheck size={16} />} title="Resumo da consulta" className="md:col-span-2" testId="secao-resumo">
                {c.appointment && <p className="mb-2 text-xs text-slate-500">{c.appointment.kind === "retorno" ? "Retorno" : "Consulta"} {c.appointment.modality} · {new Date(c.appointment.startsAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {c.appointment.status}</p>}
                {c.summary ? <p className="whitespace-pre-wrap text-sm text-slate-800">{c.summary}</p> : <p className="text-sm text-slate-500">Sem resumo.</p>}
                <div className="mt-1.5">{c.private ? <span className="chip">privado</span> : <span className="chip bg-brand-50 text-brand-800">compartilhado com o paciente</span>}</div>
                {c.notes.map((n) => (
                  <div key={n.id} className="mt-2 border-t border-navy-900/[0.06] pt-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm"><b>{n.title}</b><span className="chip">{KIND_LABEL[n.kind] ?? n.kind}</span></div>
                    {n.content && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{n.content}</p>}
                  </div>
                ))}
              </Section>

              {c.anamnesis ? (
                <Section icon={<NotebookText size={16} />} title={c.anamnesis.changeNote ? "Anamnese (revisão)" : "Anamnese"} className="md:col-span-2" testId="secao-anamnese" action={<button className="btn-ghost" onClick={() => go("anamnese")}>Ver completa</button>}>
                  {c.anamnesis.changeNote && <p className="mb-2 text-sm"><b>O que mudou:</b> {c.anamnesis.changeNote}</p>}
                  <AnamneseResumo data={c.anamnesis.data} />
                </Section>
              ) : <div className="md:col-span-2">{missing(<NotebookText size={16} />, "Anamnese", "anamnese", "Anamnese", c.date)}</div>}

              {c.assessment ? (
                <Section icon={<Ruler size={16} />} title="Avaliação física" className="md:col-span-2" testId="secao-avaliacao" action={<button className="btn-ghost" onClick={() => go("avaliacao")}>Ver detalhes</button>}>
                  <AvaliacaoResumo weightKg={c.assessment.weightKg} c={c.assessment.composition} method={c.assessment.method} />
                </Section>
              ) : <div className="md:col-span-2">{missing(<Ruler size={16} />, "Avaliação física", "avaliacao", "Avaliação", c.date)}</div>}

              {c.target ? (
                <Section icon={<Target size={16} />} title="Gasto energético" testId="secao-meta" action={<button className="btn-ghost" onClick={() => go("metas")}>Ver detalhes</button>}>
                  <GastoResumo t={c.target} />
                </Section>
              ) : missing(<Target size={16} />, "Gasto energético", "metas", "Gasto energético", c.date)}

              {c.diet ? (
                <Section icon={<ClipboardList size={16} />} title={`Plano alimentar — versão ${c.diet.versionNumber}`} testId="secao-dieta"
                  action={<div className="flex gap-1"><a className="btn-ghost" href={`/api/pdf/${c.diet.id}`} target="_blank" rel="noreferrer"><FileText size={14} /> PDF</a><a className="btn-ghost" href={`/pacientes/${patient.id}/dieta/${c.diet.planId}`}>Abrir plano</a></div>}>
                  <PlanoResumo days={c.diet.days} />
                </Section>
              ) : missing(<ClipboardList size={16} />, "Plano alimentar", "planos", "Plano alimentar", c.date)}
            </div>
          ),
          actions: editing === c.id ? undefined : <>
            <button className="btn mr-auto border-violet-200 text-violet-700 hover:bg-violet-50" data-testid="prever-retorno" onClick={() => onForecast(c.date)}><CalendarHeart size={14} /> Prever retorno</button>
            <button className="btn" onClick={() => setEditing(c.id)}><Pencil size={14} /> Editar consulta</button>
            <button className="btn-danger" onClick={() => confirm({
              title: `Apagar “${c.title}”?`, danger: true, confirmLabel: "Apagar consulta",
              message: <>A consulta de {dataBR(c.date)} sai da linha do tempo, junto com a anamnese, a avaliação física, o gasto energético e as anotações registradas nesse dia.{c.diet ? <> A dieta v{c.diet.versionNumber} já foi enviada ao paciente e continua no histórico do plano alimentar.</> : null} Os dados ficam guardados no histórico de alterações.</>,
              onConfirm: async () => { await api(`/consultations/${c.id}`, { method: "DELETE" }); await load(); },
            })}><Trash2 size={14} /> Apagar</button>
          </>,
        })) ?? null}
      />
    </>
  );
}
