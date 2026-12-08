"use client";
import { useState } from "react";
import { api } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

export function Acesso({ patient, role }: { patient: PatientInfo; role: string }) {
  const [invite, setInvite] = useState(""); const [cpf, setCpf] = useState(""); const [msg, setMsg] = useState("");
  return (
    <div className="card max-w-2xl space-y-3 p-4 text-sm">
      <div><b>Conta no aplicativo:</b> {patient.hasAccount ? "criada" : "ainda não convidado"}</div>
      <button className="btn" onClick={async () => { const r = await api(`/patients/${patient.id}/invite`, { method: "POST" }); setInvite(`${location.origin}${r.path}`); }}>{patient.hasAccount ? "Gerar novo link de acesso" : "Convidar paciente"}</button>
      {invite && <div className="rounded-2xl bg-white/50 p-2 text-xs" data-testid="invite-link">Link de primeiro acesso (válido por 72 h): <code className="break-all">{invite}</code><div className="text-slate-500">Sem e-mail/WhatsApp configurado, copie e envie ao paciente.</div></div>}
      {role === "nutritionist" && <>
        <div className="flex items-center gap-2"><b>CPF:</b> {cpf || patient.cpfMasked} {!cpf && <button className="btn-ghost" onClick={async () => setCpf((await api(`/patients/${patient.id}/reveal-cpf`, { method: "POST" })).cpf)}>Mostrar (fica registrado)</button>}</div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={async () => { await api(`/patients/${patient.id}/archive`, { body: { archived: !patient.archived } }); location.reload(); }}>{patient.archived ? "Reativar paciente" : "Arquivar paciente"}</button>
          <a className="btn" href={`/api/v1/patients/${patient.id}/export`} download={`paciente-${patient.id}.json`}>Exportar dados (LGPD)</a>
        </div>
      </>}
      {msg && <p>{msg}</p>}
    </div>
  );
}
