"use client";
import { useState } from "react";
import { Anamnese } from "./Anamnese";
import { Avaliacao } from "./Avaliacao";
import { Metas } from "./Metas";
import { Planos } from "./Planos";
import { Diario } from "./Diario";
import { Prontuario } from "./Prontuario";
import { Chat } from "./Chat";
import { Acesso } from "./Acesso";

export interface PatientInfo { id: string; fullName: string; age: number; birthDate: string; email: string; mobile: string; cpfMasked: string; sex: "M" | "F"; archived: boolean; hasAccount: boolean }

const TABS = [
  ["resumo", "Prontuário"], ["anamnese", "Anamnese"], ["avaliacao", "Avaliação física"], ["metas", "Metas"],
  ["planos", "Planos alimentares"], ["diario", "Diário"], ["chat", "Chat"], ["acesso", "Cadastro e acesso"],
] as const;

export function PatientChart({ patient, role, initialTab }: { patient: PatientInfo; role: string; initialTab: string }) {
  const [tab, setTab] = useState(initialTab);
  const tabs = role === "nutritionist" ? TABS : TABS.filter(([k]) => k === "acesso" || k === "chat");
  const go = (t: string) => { setTab(t); history.replaceState(null, "", `?aba=${t}`); };
  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold" data-testid="patient-name">{patient.fullName}{patient.archived && <span className="chip ml-2">arquivado</span>}</h1>
          <p className="text-sm text-slate-500">{patient.age} anos · {patient.sex === "F" ? "feminino" : "masculino"} · {patient.mobile} · {patient.email} · CPF {patient.cpfMasked}</p>
        </div>
      </div>
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? "tab-active whitespace-nowrap" : "tab whitespace-nowrap"} onClick={() => go(k)}>{l}</button>)}
      </nav>
      {tab === "resumo" && <Prontuario patient={patient} />}
      {tab === "anamnese" && <Anamnese patient={patient} />}
      {tab === "avaliacao" && <Avaliacao patient={patient} />}
      {tab === "metas" && <Metas patient={patient} />}
      {tab === "planos" && <Planos patient={patient} />}
      {tab === "diario" && <Diario patientId={patient.id} canComment />}
      {tab === "chat" && <Chat patientId={patient.id} />}
      {tab === "acesso" && <Acesso patient={patient} role={role} />}
    </div>
  );
}
