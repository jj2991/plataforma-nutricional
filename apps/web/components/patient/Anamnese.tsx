"use client";
import { useEffect, useState } from "react";
import type { Anamnesis } from "@porcao/core";
import { Pencil, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { NumberInput } from "../NumberInput";
import { useConfirm } from "../ConfirmDialog";
import { Timeline } from "./Timeline";
import { AnamneseView } from "./views";
import type { PatientInfo } from "./PatientChart";

const EMPTY: Anamnesis = { objective: "", exercise: [], exerciseNotes: "", conditions: "", medications: "", bowel: { timesPerWeek: null, notes: "" }, supplements: "", allergies: [], intolerances: [], aversions: [], freeNotes: "" };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const list = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/** Roteiro do nutricionista, na ordem dele. Cada anamnese é um item na linha do tempo; uma nova parte da anterior. */
export function Anamnese({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [hist, setHist] = useState<{ id: string; data: Anamnesis; createdAt: string; changeNote: string | null }[] | null>(null);
  const [a, setA] = useState<Anamnesis>(EMPTY);
  const [lists, setLists] = useState({ allergies: "", intolerances: "", aversions: "" });
  const [note, setNote] = useState("");
  const [date, setDate] = useState(newOn ?? hoje());
  const [adding, setAddingRaw] = useState(!!newOn);
  const [editing, setEditing] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const fill = (d: Anamnesis) => { setA({ ...d, exerciseNotes: d.exerciseNotes ?? "" }); setLists({ allergies: d.allergies.join(", "), intolerances: d.intolerances.join(", "), aversions: d.aversions.join(", ") }); };
  const load = () => api(`/patients/${patient.id}/anamnesis`).then((h) => { setHist(h); if (h[0]) fill(h[0].data); else setAddingRaw(true); });
  const setAdding = (v: boolean) => { setAddingRaw(v); if (v) { setEditing(null); setNote(""); setDate(newOn ?? hoje()); if (hist?.[0]) fill(hist[0].data); } };
  const startEdit = (h: { id: string; data: Anamnesis; createdAt: string; changeNote: string | null }) => { setAddingRaw(false); fill(h.data); setNote(h.changeNote ?? ""); setDate(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(h.createdAt))); setEditing(h.id); };
  const editingFirst = editing !== null && hist?.[hist.length - 1]?.id === editing;
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    await api(`/patients/${patient.id}/anamnesis`, { body: { date, editId: editing ?? undefined, data: { ...a, allergies: list(lists.allergies), intolerances: list(lists.intolerances), aversions: list(lists.aversions) }, changeNote: editing ? (editingFirst ? undefined : note || "Revisão no retorno") : hist?.length ? note || "Revisão no retorno" : undefined } });
    setNote(""); setAddingRaw(false); setEditing(null); load();
  }
  const T = (label: string, k: "objective" | "conditions" | "medications" | "supplements" | "freeNotes", rows = 2) => (
    <div><label className="label" htmlFor={`an-${k}`}>{label}</label><textarea id={`an-${k}`} rows={rows} className="input" value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} /></div>
  );
  const form = (
      <div className="card space-y-3 p-4" data-testid="anamnese">
        <div className="grid gap-2 md:grid-cols-[170px_1fr]">
          <div><label className="label" htmlFor="an-date">Data</label><input id="an-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          {!!hist?.length && !editingFirst && <div><label className="label" htmlFor="an-note">O que mudou desde a anterior</label><input id="an-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: iniciou creatina; treina 5x/semana" /></div>}
        </div>
        {!!hist?.length && !editing && <p className="text-[11px] text-slate-500">Os campos já vêm com a anamnese anterior. Altere só o que mudou.</p>}
        {T("1. Objetivo do paciente", "objective")}
        <div>
          <span className="label">2. Exercício físico</span>
          {a.exercise.map((x, i) => (
            <div key={i} className="mb-1 grid grid-cols-2 gap-1 md:grid-cols-[repeat(5,minmax(0,1fr))_auto]" data-testid="modalidade">
              <input className="input" placeholder="Modalidade" aria-label="Modalidade" value={x.modality} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, modality: e.target.value } : y)) })} />
              <NumberInput placeholder="vezes/semana" aria-label="Frequência semanal" value={x.frequencyPerWeek} onValue={(v) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, frequencyPerWeek: v } : y)) })} />
              <NumberInput integer placeholder="minutos" aria-label="Duração em minutos" value={x.durationMin} onValue={(v) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, durationMin: v } : y)) })} />
              <textarea rows={1} className="input col-span-2" placeholder="Observações" aria-label="Observações do exercício" value={x.notes} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, notes: e.target.value } : y)) })} />
              <button type="button" className="btn-ghost col-span-2 justify-center text-red-600 md:col-span-1" aria-label={`Excluir modalidade ${x.modality || i + 1}`} title="Excluir modalidade" data-testid="excluir-modalidade" onClick={() => setA({ ...a, exercise: a.exercise.filter((_, j) => j !== i) })}><Trash2 size={16} aria-hidden /></button>
            </div>
          ))}
          <button className="btn-ghost" onClick={() => setA({ ...a, exercise: [...a.exercise, { modality: "", frequencyPerWeek: null, durationMin: null, notes: "" }] })}>+ Modalidade</button>
          <textarea rows={2} className="input mt-1" placeholder="Anotações sobre a rotina de exercícios (texto livre)" aria-label="Exercício físico: texto livre" data-testid="exercicio-livre" value={a.exerciseNotes ?? ""} onChange={(e) => setA({ ...a, exerciseNotes: e.target.value })} />
        </div>
        {T("3. Patologias ou condições de saúde", "conditions")}
        {T("4. Medicamentos em uso", "medications")}
        <div className="grid grid-cols-3 gap-2">
          <div><label className="label" htmlFor="an-bowel">5. Evacuações por semana</label><NumberInput id="an-bowel" value={a.bowel.timesPerWeek} onValue={(v) => setA({ ...a, bowel: { ...a.bowel, timesPerWeek: v } })} /></div>
          <div className="col-span-2"><label className="label" htmlFor="an-bowel-n">Observações intestinais</label><textarea id="an-bowel-n" rows={2} className="input" value={a.bowel.notes} onChange={(e) => setA({ ...a, bowel: { ...a.bowel, notes: e.target.value } })} /></div>
        </div>
        {T("6. Suplementos em uso", "supplements")}
        <div><label className="label" htmlFor="an-alg">7. Alergia alimentar (separe por vírgula)</label><input id="an-alg" className="input" value={lists.allergies} onChange={(e) => setLists({ ...lists, allergies: e.target.value })} /></div>
        <div><label className="label" htmlFor="an-int">8. Intolerância alimentar</label><input id="an-int" className="input" value={lists.intolerances} onChange={(e) => setLists({ ...lists, intolerances: e.target.value })} /></div>
        <div><label className="label" htmlFor="an-av">9. Alimentos de que não gosta</label><input id="an-av" className="input" value={lists.aversions} onChange={(e) => setLists({ ...lists, aversions: e.target.value })} /></div>
        {T("Anamnese livre / observações", "freeNotes", 3)}
        <div className="flex items-center gap-2"><button className="btn-primary" onClick={save}>{editing ? "Salvar alterações" : "Salvar anamnese"}</button>{editing && <button className="btn" onClick={() => { setEditing(null); if (hist?.[0]) fill(hist[0].data); }}>Cancelar</button>}</div>
      </div>
  );
  return (
    <>
      {dialog}
      <Timeline title="Anamnese" newLabel="Nova anamnese" adding={adding} setAdding={setAdding} form={form} testId="linha-anamnese"
        empty="Nenhuma anamnese registrada."
        items={hist?.map((h, i) => ({
          key: h.id, date: h.createdAt, title: i === hist.length - 1 ? "Anamnese inicial" : "Anamnese revisada",
          chips: h.changeNote ? <span className="chip">{h.changeNote}</span> : undefined,
          body: editing === h.id ? form : <AnamneseView data={h.data} />,
          actions: editing === h.id ? undefined : <><button className="btn" onClick={() => startEdit(h)}><Pencil size={14} /> Editar</button><button className="btn-danger" onClick={() => confirm({ title: "Apagar esta anamnese?", danger: true, confirmLabel: "Apagar", message: `A anamnese de ${new Date(h.createdAt).toLocaleDateString("pt-BR")} sai da linha do tempo e da consulta desse dia. Fica guardada no histórico de alterações.`, onConfirm: async () => { await api(`/clinical/anamnese/${h.id}`, { method: "DELETE" }); await load(); } })}><Trash2 size={14} /> Apagar</button></>,
        })) ?? null}
      />
    </>
  );
}
