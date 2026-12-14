"use client";
import { useEffect, useState } from "react";
import { Copy, MessageCircle, Pencil } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import type { PatientInfo } from "./PatientChart";
import { waPhone } from "./Comparador";

type Mode = "manual" | "dias" | "apos_previsao";
interface AccessState { enabled: boolean; rule: { mode: Mode; days: number }; from: string | null; expiresAt: string | null; forecastDate: string | null; active: boolean; login?: { email: string | null; missing: string[] } }
const br = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export function Acesso({ patient, role }: { patient: PatientInfo; role: string }) {
  const [cpf, setCpf] = useState("");
  return (
    <div className="max-w-2xl space-y-4">
      <div className="card space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><b>Cadastro:</b> {patient.incomplete ? <span className="text-warn">incompleto</span> : "completo"}</div>
          <a className="btn" href={`/pacientes/${patient.id}/cadastro`} data-testid="editar-cadastro-acesso"><Pencil size={14} /> Editar cadastro</a>
        </div>
        {role === "nutritionist" && <div className="flex items-center gap-2"><b>CPF:</b> {cpf || patient.cpfMasked || "não informado"} {!cpf && patient.cpfMasked && <button className="btn-ghost" onClick={async () => setCpf((await api(`/patients/${patient.id}/reveal-cpf`, { method: "POST" })).cpf)}>Mostrar (fica registrado)</button>}</div>}
      </div>
      <AppAccess patient={patient} />
      {role === "nutritionist" && (
        <div className="card flex flex-wrap gap-2 p-4 text-sm">
          <a className="btn" href={`/api/v1/patients/${patient.id}/export`} download={`paciente-${patient.id}.json`}>Exportar dados (LGPD)</a>
        </div>
      )}
    </div>
  );
}

/** Acesso ao aplicativo: liga/desliga, desativação automática e reativação na nova consulta. */
function AppAccess({ patient }: { patient: PatientInfo }) {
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
          {s?.login && !s.login.missing.length && <p className="text-slate-600" data-testid="acesso-login">Login: <b>{s.login.email}</b> · Senha: <b>CPF do cadastro</b> (só os números)</p>}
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
      {s?.login && s.login.missing.length > 0 && (
        <p className="rounded-2xl bg-amber-50 p-3 text-warn" data-testid="acesso-falta">
          Sem acesso ao app: falta o {s.login.missing.join(" e o ")} no cadastro. O login do paciente é o e-mail e a senha é o CPF. <a className="font-semibold underline" href={`/pacientes/${patient.id}/cadastro`}>Completar cadastro</a>
        </p>
      )}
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
      {s?.login && !s.login.missing.length && <Convite patient={patient} email={s.login.email!} onError={setErr} onMsg={setMsg} />}
      {msg && <p className="text-brand-700">{msg}</p>}
      {err && <p className="text-red-700">{err}</p>}
    </div>
  );
}

/** Convite para o app: copiar o link ou abrir o WhatsApp Web com a mensagem pronta. */
function Convite({ patient, email, onError, onMsg }: { patient: PatientInfo; email: string; onError: (s: string) => void; onMsg: (s: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function link() {
    const r = await api<{ path: string }>(`/patients/${patient.id}/invite`, { method: "POST" });
    return `${location.origin}${r.path}`;
  }
  const texto = (url: string) => `Olá, ${patient.fullName.split(" ")[0]}! Seu acesso ao aplicativo do seu acompanhamento nutricional está liberado.\n\nAcesse: ${url}\nLogin: ${email}\nSenha: seu CPF (só os números)\n\nNo celular, abra o link e use "Adicionar à tela de início" para ter o app sempre à mão.`;
  async function run(kind: "copy" | "whats") {
    onError(""); onMsg(""); setBusy(true);
    // A janela do WhatsApp abre já no clique (o navegador bloqueia pop-up aberto depois de esperar a rede).
    const w = kind === "whats" ? window.open("about:blank", "_blank") : null;
    try {
      const url = await link();
      if (kind === "copy") {
        await navigator.clipboard.writeText(texto(url));
        onMsg("Convite copiado (link, login e senha). É só colar para o paciente.");
      } else {
        const href = `https://wa.me/${waPhone(patient.mobile)}?text=${encodeURIComponent(texto(url))}`;
        if (w) w.location.href = href; else location.href = href;
      }
    } catch (e) { w?.close(); onError(e instanceof ApiError ? e.message : "Não foi possível preparar o convite."); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-1" data-testid="convite">
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={busy} onClick={() => run("whats")} data-testid="convite-whats"><MessageCircle size={16} /> Enviar convite pelo WhatsApp</button>
        <button className="btn" disabled={busy} onClick={() => run("copy")} data-testid="convite-copiar"><Copy size={16} /> Copiar convite</button>
      </div>
      {!patient.mobile && <p className="text-xs text-slate-500">Sem celular no cadastro: o WhatsApp abre para você escolher o contato.</p>}
    </div>
  );
}
