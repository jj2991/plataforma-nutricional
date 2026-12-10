"use client";
import { Archive, ArchiveRestore, CalendarClock, CalendarHeart, CalendarPlus, Pencil, Smartphone, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { KIND, hm, statusLabel, ymd, type Appt } from "@/lib/agenda";
import { AppointmentModal, draftFrom, newDraft, type Draft } from "../agenda/AppointmentModal";
import { api, prefetch } from "@/lib/api-client";
import { useConfirm } from "../ConfirmDialog";
import { Anamnese } from "./Anamnese";
import { Avaliacao } from "./Avaliacao";
import { Metas } from "./Metas";
import { Planos } from "./Planos";
import { Financeiro } from "./Financeiro";
import { Consultas } from "./Consultas";
import { Acesso } from "./Acesso";
import { BeforeAfterLoader } from "../BeforeAfter";

export interface PatientInfo { id: string; fullName: string; age: number | null; birthDate: string | null; email: string | null; mobile: string | null; cpfMasked: string | null; sex: "M" | "F" | null; incomplete?: boolean; archived: boolean; hasAccount: boolean; notes?: string | null }

const TABS = [
  ["consultas", "Resumo"], ["anamnese", "Anamnese"], ["avaliacao", "Avaliação física"], ["metas", "Gasto energético"],
  ["planos", "Plano alimentar"], ["financeiro", "Financeiro"], ["acesso", "Cadastro e acesso"],
] as const;
/** Links antigos (?aba=resumo, ?aba=diario) caem no Resumo. */
const normalize = (t: string) => (TABS.some(([k]) => k === t) ? t : "consultas");

export function PatientChart({ patient, role, initialTab, initialNewOn }: { patient: PatientInfo; role: string; initialTab: string; initialNewOn?: string }) {
  const [tab, setTab] = useState(role === "nutritionist" ? normalize(initialTab) : "acesso");
  /** Data da consulta para a qual o formulário "Nova …" deve abrir já preenchido. */
  const [newOn, setNewOn] = useState<string | undefined>(initialNewOn);
  const tabs = role === "nutritionist" ? TABS : TABS.filter(([k]) => k === "acesso");
  const { confirm, dialog } = useConfirm();
  const go = (t: string, date?: string) => {
    setTab(t); setNewOn(date);
    history.replaceState(null, "", `?aba=${t}${date ? `&nova=${date}` : ""}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const first = patient.fullName.split(" ")[0];
  // Agenda do paciente: próxima consulta e previsão de retorno, e a janela de agendamento.
  const [appts, setAppts] = useState<Appt[]>([]);
  const [draft, setDraft] = useState<{ d: Draft; base?: string } | null>(null);
  const loadAppts = () => { if (role !== "patient") api<Appt[]>(`/patients/${patient.id}/appointments`).then(setAppts).catch(() => setAppts([])); };
  useEffect(loadAppts, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Adianta os dados das outras abas: trocar de aba fica instantâneo.
  useEffect(() => {
    if (role !== "nutritionist") return;
    const b = `/patients/${patient.id}`;
    prefetch([`${b}/consultations`, `${b}/anamnesis`, `${b}/assessments`, `${b}/targets`, `${b}/plans`, `${b}/versions`, `${b}/finance`]);
  }, [patient.id, role]);
  const now = Date.now();
  const nextConsult = [...appts].reverse().find((a) => !a.allDay && new Date(a.endsAt).getTime() >= now && a.status !== "cancelada" && a.status !== "faltou");
  const forecast = [...appts].reverse().find((a) => a.kind === "previsao" && (a.status === "agendada" || a.status === "confirmada"));
  const schedule = (kind: "consulta" | "previsao", base?: string) => setDraft({ d: newDraft({ kind, patientId: patient.id, date: kind === "previsao" && base ? ymd(new Date(new Date(`${base}T12:00`).getTime() + 30 * 864e5)) : ymd(new Date()) }), base });
  const edit = (a: Appt) => setDraft({ d: draftFrom({ a, patientName: patient.fullName }) });
  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6">
      {dialog}
      {draft && <AppointmentModal initial={draft.d} baseDate={draft.base} fixedPatient={{ id: patient.id, fullName: patient.fullName }} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); loadAppts(); }} />}
      {/* Nome em cima e botões sempre na linha de baixo: a posição não muda entre as abas. */}
      <div className="mb-3 flex flex-col gap-2">
        <div>
          <h1 className="large-title" data-testid="patient-name">{patient.fullName}{patient.archived && <span className="chip ml-2">arquivado</span>}</h1>
          <p className="text-sm text-slate-500">{[patient.age != null ? `${patient.age} anos` : null, patient.sex ? (patient.sex === "F" ? "feminino" : "masculino") : null, patient.mobile, patient.email, patient.cpfMasked ? `CPF ${patient.cpfMasked}` : null].filter(Boolean).join(" · ")}</p>
          {patient.incomplete && <p className="mt-1 text-sm text-warn" data-testid="cadastro-incompleto">Cadastro incompleto: falta {[!patient.birthDate && "nascimento", !patient.sex && "sexo", !patient.mobile && "celular", !patient.email && "e-mail", !patient.cpfMasked && "CPF"].filter(Boolean).join(", ")}. {role !== "patient" && <a className="underline" href={`/pacientes/${patient.id}/cadastro`}>Completar cadastro</a>}</p>}
          {patient.notes && <p className="mt-0.5 whitespace-pre-line text-sm text-slate-600" data-testid="obs-paciente"><b>Obs.:</b> {patient.notes}</p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="agenda-paciente">
            {nextConsult && <button className={`chip ${KIND.consulta.chip}`} onClick={() => edit(nextConsult)}><CalendarClock size={12} className="mr-1" />Próxima consulta: {new Date(nextConsult.startsAt).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })} · {hm(new Date(nextConsult.startsAt))} · {statusLabel(nextConsult.kind, nextConsult.status).toLowerCase()}</button>}
            {forecast && <button className={`chip ${KIND.previsao.chip}`} onClick={() => edit(forecast)} data-testid="previsao-paciente"><CalendarHeart size={12} className="mr-1" />Previsão de retorno: {new Date(forecast.startsAt).toLocaleDateString("pt-BR")} · {statusLabel(forecast.kind, forecast.status).toLowerCase()}</button>}
          </div>
        </div>
        {role === "nutritionist" && (
          <div className="flex flex-wrap gap-2">
            <a href={`/pacientes/${patient.id}/cadastro`} className="btn" data-testid="editar-cadastro"><Pencil size={16} /> Editar cadastro</a>
            <button className="btn" data-testid="agendar-paciente" onClick={() => schedule("consulta")}><CalendarPlus size={16} /> Agendar</button>
            <a href={`/pacientes/${patient.id}/como-paciente`} className="btn-primary" data-testid="ver-como-paciente"><Smartphone size={16} /> Ver como paciente</a>
            <button className="btn" data-testid="arquivar-paciente" onClick={() => confirm(patient.archived ? {
              title: `Reativar ${first}?`, confirmLabel: "Reativar", message: "O paciente volta para a lista de ativos.",
              onConfirm: async () => { await api(`/patients/${patient.id}/archive`, { body: { archived: false } }); location.reload(); },
            } : {
              title: `Arquivar ${first}?`, confirmLabel: "Arquivar",
              message: "O paciente sai da lista de ativos e fica em “Arquivados”. Nada é apagado e dá para reativar quando quiser.",
              onConfirm: async () => { await api(`/patients/${patient.id}/archive`, { body: { archived: true } }); location.href = "/pacientes"; },
            })}>{patient.archived ? <><ArchiveRestore size={16} /> Reativar</> : <><Archive size={16} /> Arquivar</>}</button>
            <button className="btn-danger" data-testid="apagar-paciente" onClick={() => confirm({
              title: `Apagar ${patient.fullName}?`, danger: true, confirmLabel: "Apagar paciente",
              message: <>O paciente some da clínica e perde o acesso ao aplicativo. As consultas, avaliações e dietas ficam guardadas no histórico de alterações, mas não aparecem mais. <b>Se a ideia é só tirar da lista, use “Arquivar”.</b></>,
              onConfirm: async () => { await api(`/patients/${patient.id}`, { method: "DELETE" }); location.href = "/pacientes"; },
            })}><Trash2 size={16} /> Apagar</button>
          </div>
        )}
      </div>
      {role === "nutritionist" && <div className="mb-4"><BeforeAfterLoader patientId={patient.id} /></div>}
      <nav className="segmented mb-4 flex">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? "tab-active whitespace-nowrap" : "tab whitespace-nowrap"} onClick={() => go(k)}>{l}</button>)}
      </nav>
      {tab === "consultas" && <Consultas patient={patient} go={go} onForecast={(date) => schedule("previsao", date)} />}
      {tab === "anamnese" && <Anamnese key={`an-${newOn}`} patient={patient} newOn={newOn} />}
      {tab === "avaliacao" && <Avaliacao key={`av-${newOn}`} patient={patient} newOn={newOn} />}
      {tab === "metas" && <Metas key={`mt-${newOn}`} patient={patient} newOn={newOn} />}
      {tab === "planos" && <Planos key={`pl-${newOn}`} patient={patient} newOn={newOn} />}
      {tab === "financeiro" && <Financeiro patient={patient} />}
      {tab === "acesso" && <Acesso patient={patient} role={role} />}
    </div>
  );
}
