"use client";
import { useEffect, useState } from "react";
import type { Anamnesis } from "@porcao/core";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

const EMPTY: Anamnesis = { objective: "", exercise: [], conditions: "", medications: "", bowel: { timesPerWeek: null, notes: "" }, supplements: "", allergies: [], intolerances: [], aversions: [], freeNotes: "" };
const list = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/** Roteiro do nutricionista, na ordem dele. Cada salvamento cria uma revisão (histórico preservado). */
export function Anamnese({ patient }: { patient: PatientInfo }) {
  const [hist, setHist] = useState<{ id: string; data: Anamnesis; createdAt: string; changeNote: string | null }[]>([]);
  const [a, setA] = useState<Anamnesis>(EMPTY);
  const [lists, setLists] = useState({ allergies: "", intolerances: "", aversions: "" });
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const load = () => api(`/patients/${patient.id}/anamnesis`).then((h) => {
    setHist(h);
    if (h[0]) { setA(h[0].data); setLists({ allergies: h[0].data.allergies.join(", "), intolerances: h[0].data.intolerances.join(", "), aversions: h[0].data.aversions.join(", ") }); }
  });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    await api(`/patients/${patient.id}/anamnesis`, { body: { data: { ...a, allergies: list(lists.allergies), intolerances: list(lists.intolerances), aversions: list(lists.aversions) }, changeNote: hist.length ? note || "Revisão no retorno" : undefined } });
    setMsg("Anamnese salva"); setNote(""); load();
  }
  const T = (label: string, k: "objective" | "conditions" | "medications" | "supplements" | "freeNotes", rows = 2) => (
    <div><label className="label" htmlFor={`an-${k}`}>{label}</label><textarea id={`an-${k}`} rows={rows} className="input" value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} /></div>
  );
  const prev = hist[1]?.data;
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="card space-y-3 p-4" data-testid="anamnese">
        {T("1. Objetivo do paciente", "objective")}
        <div>
          <span className="label">2. Exercício físico</span>
          {a.exercise.map((x, i) => (
            <div key={i} className="mb-1 grid grid-cols-2 gap-1 md:grid-cols-5">
              <input className="input" placeholder="Modalidade" aria-label="Modalidade" value={x.modality} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, modality: e.target.value } : y)) })} />
              <input className="input" placeholder="vezes/semana" aria-label="Frequência semanal" inputMode="numeric" value={x.frequencyPerWeek ?? ""} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, frequencyPerWeek: e.target.value ? Number(e.target.value) : null } : y)) })} />
              <input className="input" placeholder="minutos" aria-label="Duração em minutos" inputMode="numeric" value={x.durationMin ?? ""} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, durationMin: e.target.value ? Number(e.target.value) : null } : y)) })} />
              <input className="input md:col-span-2" placeholder="Observações" aria-label="Observações do exercício" value={x.notes} onChange={(e) => setA({ ...a, exercise: a.exercise.map((y, j) => (j === i ? { ...y, notes: e.target.value } : y)) })} />
            </div>
          ))}
          <button className="btn-ghost" onClick={() => setA({ ...a, exercise: [...a.exercise, { modality: "", frequencyPerWeek: null, durationMin: null, notes: "" }] })}>+ Modalidade</button>
        </div>
        {T("3. Patologias ou condições de saúde", "conditions")}
        {T("4. Medicamentos em uso", "medications")}
        <div className="grid grid-cols-3 gap-2">
          <div><label className="label" htmlFor="an-bowel">5. Evacuações por semana</label><input id="an-bowel" className="input" inputMode="numeric" value={a.bowel.timesPerWeek ?? ""} onChange={(e) => setA({ ...a, bowel: { ...a.bowel, timesPerWeek: e.target.value ? Number(e.target.value) : null } })} /></div>
          <div className="col-span-2"><label className="label" htmlFor="an-bowel-n">Observações intestinais</label><input id="an-bowel-n" className="input" value={a.bowel.notes} onChange={(e) => setA({ ...a, bowel: { ...a.bowel, notes: e.target.value } })} /></div>
        </div>
        {T("6. Suplementos em uso", "supplements")}
        <div><label className="label" htmlFor="an-alg">7. Alergia alimentar (separe por vírgula)</label><input id="an-alg" className="input" value={lists.allergies} onChange={(e) => setLists({ ...lists, allergies: e.target.value })} /></div>
        <div><label className="label" htmlFor="an-int">8. Intolerância alimentar</label><input id="an-int" className="input" value={lists.intolerances} onChange={(e) => setLists({ ...lists, intolerances: e.target.value })} /></div>
        <div><label className="label" htmlFor="an-av">9. Alimentos de que não gosta</label><input id="an-av" className="input" value={lists.aversions} onChange={(e) => setLists({ ...lists, aversions: e.target.value })} /></div>
        {T("Anamnese livre / observações", "freeNotes", 3)}
        {hist.length > 0 && <div><label className="label" htmlFor="an-note">O que mudou desde a última revisão</label><input id="an-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: iniciou creatina; treina 5x/semana" /></div>}
        <div className="flex items-center gap-2"><button className="btn-primary" onClick={save}>Salvar anamnese</button>{msg && <span className="text-sm text-ok">{msg}</span>}</div>
      </div>
      <aside className="space-y-2">
        <h3 className="text-sm font-semibold">Histórico</h3>
        {hist.map((h) => <div key={h.id} className="card p-2 text-xs"><b>{new Date(h.createdAt).toLocaleString("pt-BR")}</b><div className="text-slate-500">{h.changeNote ?? "Anamnese inicial"}</div></div>)}
        {prev && <div className="card p-2 text-xs text-slate-600"><b>Revisão anterior:</b> objetivo “{prev.objective}”; suplementos: {prev.supplements || "—"}; alergias: {prev.allergies.join(", ") || "—"}</div>}
      </aside>
    </div>
  );
}
