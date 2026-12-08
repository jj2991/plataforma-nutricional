"use client";
import { Smartphone } from "lucide-react";
import { useState } from "react";
import { Anamnese } from "./Anamnese";
import { Avaliacao } from "./Avaliacao";
import { Metas } from "./Metas";
import { Planos } from "./Planos";
import { Diario } from "./Diario";
import { Prontuario } from "./Prontuario";
import { Acesso } from "./Acesso";
import { BeforeAfterLoader } from "../BeforeAfter";

export interface PatientInfo { id: string; fullName: string; age: number; birthDate: string; email: string; mobile: string; cpfMasked: string; sex: "M" | "F"; archived: boolean; hasAccount: boolean }

const TABS = [
  ["resumo", "Prontuário"], ["anamnese", "Anamnese"], ["avaliacao", "Avaliação física"], ["metas", "Metas"],
  ["planos", "Planos alimentares"], ["diario", "Diário"], ["acesso", "Cadastro e acesso"],
] as const;

export function PatientChart({ patient, role, initialTab }: { patient: PatientInfo; role: string; initialTab: string }) {
  const [tab, setTab] = useState(initialTab);
  const tabs = role === "nutritionist" ? TABS : TABS.filter(([k]) => k === "acesso");
  const go = (t: string) => { setTab(t); history.replaceState(null, "", `?aba=${t}`); };
  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="large-title" data-testid="patient-name">{patient.fullName}{patient.archived && <span className="chip ml-2">arquivado</span>}</h1>
          <p className="text-sm text-slate-500">{patient.age} anos · {patient.sex === "F" ? "feminino" : "masculino"} · {patient.mobile} · {patient.email} · CPF {patient.cpfMasked}</p>
        </div>
        {role === "nutritionist" && <a href={`/pacientes/${patient.id}/como-paciente`} className="btn-primary" data-testid="ver-como-paciente"><Smartphone size={16} /> Ver como paciente</a>}
      </div>
      {role === "nutritionist" && <div className="mb-4"><BeforeAfterLoader patientId={patient.id} /></div>}
      <nav className="segmented mb-4 flex">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? "tab-active whitespace-nowrap" : "tab whitespace-nowrap"} onClick={() => go(k)}>{l}</button>)}
      </nav>
      {tab === "resumo" && <Prontuario patient={patient} />}
      {tab === "anamnese" && <Anamnese patient={patient} />}
      {tab === "avaliacao" && <Avaliacao patient={patient} />}
      {tab === "metas" && <Metas patient={patient} />}
      {tab === "planos" && <Planos patient={patient} />}
      {tab === "diario" && <Diario patientId={patient.id} canComment />}
      {tab === "acesso" && <Acesso patient={patient} role={role} />}
    </div>
  );
}
