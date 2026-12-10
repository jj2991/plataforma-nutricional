"use client";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";

type Mode = "manual" | "dias" | "apos_previsao";
interface AccessState { enabled: boolean; rule: { mode: Mode; days: number }; from: string | null; expiresAt: string | null; forecastDate: string | null; active: boolean }
const br = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export function Acesso({ patient, role }: { patient: PatientInfo; role: string }) {
  const [invite, setInvite] = useState(""); const [cpf, setCpf] = useState("");
  return (
    <div className="max-w-2xl space-y-4">
      <div className="card space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><b>Cadastro:</b> {patient.incomplete ? <span className="text-warn">incompleto</span> : "completo"}</div>
          <a className="btn" href={`/pacientes/${patient.id}/cadastro`} data-testid="editar-cadastro-acesso"><Pencil size={14} /> Editar cadastro</a>
        </div>
        {role === "nutritionist" && <div className="flex items-center gap-2"><b>CPF:</b> {cpf || patient.cpfMasked || "não informado"} {!cpf && patient.cpfMasked && <button className="btn-ghost" onClick={async () => setCpf((await api(`/patients/${patient.id}/reveal-cpf`, { method: "POST" })).cpf)}>Mostrar (fica registrado)</button>}</div>}
      </div>
      <AppAccess patient={patient} onInvite={setInvite} invite={invite} />
      {role === "nutritionist" && (
        <div className="card flex flex-wrap gap-2 p-4 text-sm">
          <a className="btn" href={`/api/v1/patients/${patient.id}/export`} download={`paciente-${patient.id}.json`}>Exportar dados (LGPD)</a>
        </div>
      )}
    </div>
  );
}

/** Acesso ao aplicativo: liga/desliga, desativação automática e reativação na nova consulta. */
function AppAccess({ patient, invite, onInvite }: { patient: PatientInfo; invite: string; onInvite: (s: string) => void }) {
  const [s, setS] = useState<AccessState | null>(null);
  const [mode, setMode] = useState<Mode>("manual");
  // Um número para cada regra: trocar de opção não mistura os dias.
  const [dDias, setDDias] = useState("30"); const [dPrev, setDPrev] = useState("7");
  const days = mode === "dias" ? dDias : dPrev;
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const apply = (x: AccessState) => { setS(x); setMode(x.rule.mode); if (x.rule.mode === "dias") setDDias(String(x.rule.days)); if (x.rule.mode === "apos_previsao") setDPrev(String(x.rule.days)); };
  useEffect(() => { api<AccessState>(`/patients/${patient.id}/app-access`).then(apply).catch(() => setErr("Não foi possível carregar o acesso.")); }, [patient.id]);
  async function save(body: Record<string, unknown>, ok: string) {
    setErr(""); setMsg("");
    try { apply(await api<AccessState>(`/patients/${patient.id}/app-access`, { method: "PUT", body })); setMsg(ok); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Não foi possível salvar."); }
  }
  const dirty = s && (mode !== s.rule.mode || (mode !== "manual" && String(s.rule.days) !== days));
  const expired = s && s.enabled && !s.active;
  return (
    <div className="card space-y-3 p-4 text-sm" data-testid="acesso-app">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Acesso ao aplicativo</h3>
          <p className="text-slate-600">Conta: {patient.hasAccount ? "criada" : "ainda não convidado"}</p>
        </div>
        {s && (
          <button role="switch" aria-checked={s.active} data-testid="acesso-switch"
            onClick={() => save({ enabled: !s.active }, s.active ? "Acesso desativado." : "Acesso ativado.")}
            className={`flex items-center gap-2 rounded-full px-1 py-1 pr-3 font-semibold transition ${s.active ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-700"}`}>
            <span className={`h-6 w-6 rounded-full bg-white shadow transition ${s.active ? "translate-x-0" : ""}`} />
            {s.active ? "Ativo" : "Desativado"}
          </button>
        )}
      </div>
      {s && (
        <p className={s.active ? "text-slate-600" : "text-warn"} data-testid="acesso-status">
          {!s.enabled ? "O paciente não consegue entrar no aplicativo até você ativar de novo (ou até a próxima consulta)."
            : expired ? `Desativado automaticamente em ${br(s.expiresAt!)}. Volta sozinho na próxima consulta, ou ative agora.`
            : s.expiresAt ? `Ativo até ${br(s.expiresAt)}${s.rule.mode === "apos_previsao" && s.forecastDate ? ` (${s.rule.days} dias após a previsão de retorno de ${br(s.forecastDate)})` : ""}.`
            : s.rule.mode === "apos_previsao" ? "Ativo. Ainda não há previsão de retorno agendada: a data de desativação aparece quando houver."
            : "Ativo, sem data para desativar."}
        </p>
      )}
      <div className="rounded-2xl bg-white/50 p-3">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Desativar automaticamente</div>
        <div className="space-y-2">
          <label className="flex items-center gap-2"><input type="radio" name="acesso-modo" checked={mode === "manual"} onChange={() => setMode("manual")} /> Não desativar sozinho</label>
          <label className="flex flex-wrap items-center gap-2"><input type="radio" name="acesso-modo" checked={mode === "dias"} onChange={() => setMode("dias")} /> Daqui a
            <input className="input w-20 px-2 text-center" inputMode="numeric" aria-label="Dias (daqui a)" value={dDias} onFocus={() => setMode("dias")} onChange={(e) => { setMode("dias"); setDDias(e.target.value.replace(/\D/g, "")); }} /> dias</label>
          <label className="flex flex-wrap items-center gap-2"><input type="radio" name="acesso-modo" checked={mode === "apos_previsao"} onChange={() => setMode("apos_previsao")} />
            <input className="input w-20 px-2 text-center" inputMode="numeric" aria-label="Dias após a previsão de retorno" value={dPrev} onFocus={() => setMode("apos_previsao")} onChange={(e) => { setMode("apos_previsao"); setDPrev(e.target.value.replace(/\D/g, "")); }} /> dias após a última previsão de retorno agendada</label>
        </div>
        <p className="mt-2 text-xs text-slate-500">A cada nova consulta (consulta marcada como realizada, ou avaliação, anamnese, gasto energético ou resumo lançados com data de hoje), o acesso é reativado e a contagem recomeça com esta mesma regra.</p>
        {dirty && <button className="btn-primary mt-2" data-testid="acesso-salvar-regra" onClick={() => save({ rule: { mode, days: Number(days) || 0 } }, "Regra salva.")}>Salvar regra</button>}
      </div>
      <button className="btn" onClick={async () => { try { const r = await api(`/patients/${patient.id}/invite`, { method: "POST" }); onInvite(`${location.origin}${r.path}`); } catch (e) { setErr(e instanceof ApiError ? e.message : "Erro ao gerar o convite."); } }}>{patient.hasAccount ? "Gerar novo link de acesso" : "Convidar paciente"}</button>
      {invite && <div className="rounded-2xl bg-white/50 p-2 text-xs" data-testid="invite-link">Link de primeiro acesso (válido por 72 h): <code className="break-all">{invite}</code><div className="text-slate-500">Copie e envie ao paciente.</div></div>}
      {msg && <p className="text-brand-700">{msg}</p>}
      {err && <p className="text-red-700">{err}</p>}
    </div>
  );
}
