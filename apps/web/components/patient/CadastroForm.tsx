"use client";
import { useEffect, useState } from "react";
import { ageOn, parseBirthDate, isValidCpf, normalizeMobile, normalizeIntlMobile } from "@porcao/core";
import { api, ApiError } from "@/lib/api-client";
import { COUNTRIES, maskCpf, maskDate, maskPhone } from "@/lib/masks";

export interface CadastroValues { fullName: string; birthDate: string; email: string; ddi: string; mobile: string; cpf: string; sex: string; notes: string; locationId: string }
export const EMPTY_CADASTRO: CadastroValues = { fullName: "", birthDate: "", email: "", ddi: "55", mobile: "", cpf: "", sex: "", notes: "", locationId: "" };

/** Cadastro: nome completo, nascimento, e-mail, celular (DDI + DDD) e CPF, com as máscaras aplicadas enquanto digita.
 *  Usado para paciente novo e para completar o cadastro (ex.: paciente trazido do Dietbox). */
export function CadastroForm({ initial = EMPTY_CADASTRO, title, submitLabel, onSave, note, cpfOnFile, backHref }: { initial?: CadastroValues; title: string; submitLabel: string; onSave: (body: Record<string, string>) => Promise<void>; note?: string;
  /** CPF já guardado (mascarado): o campo fica opcional e em branco mantém o atual */ cpfOnFile?: string | null; backHref?: string }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [err, setErr] = useState("");
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { api<{ id: string; name: string }[]>("/settings/locations").then(setLocations).catch(() => setLocations([])); }, []);
  const bd = parseBirthDate(v.birthDate);
  const fullMobile = v.ddi === "55" ? v.mobile : `+${v.ddi} ${v.mobile}`;
  const mobileOk = v.ddi === "55" ? !!normalizeMobile(v.mobile) : !!normalizeIntlMobile(fullMobile);
  const hints: Record<string, string> = {
    birthDate: v.birthDate.length === 10 ? (bd ? `${ageOn(bd)} anos` : "Data inválida") : "",
    mobile: v.mobile ? (mobileOk ? "✓ Celular válido" : v.ddi === "55" ? "Informe DDD + 9 dígitos" : "Número incompleto") : v.ddi === "55" ? "" : "Número sem o código do país",
    cpf: v.cpf ? (v.cpf.length === 14 ? (isValidCpf(v.cpf) ? "✓ CPF válido" : "CPF inválido") : "") : "",
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setErrors({});
    try {
      await onSave({ fullName: v.fullName, birthDate: v.birthDate, email: v.email, mobile: fullMobile, cpf: v.cpf, sex: v.sex, notes: v.notes, locationId: v.locationId });
    } catch (e) {
      if (e instanceof ApiError) { setErr(e.message); setErrors((e.issues as Record<string, string[]>) ?? {}); }
    }
  }
  const hint = (k: string) => (errors[k]?.[0] ?? hints[k]) ? <div className={`mt-0.5 text-xs ${errors[k] ? "text-red-700" : "text-slate-500"}`}>{errors[k]?.[0] ?? hints[k]}</div> : null;
  const req = <span className="ml-0.5 text-red-600" aria-hidden>*</span>;
  return (
    <form onSubmit={submit} className="max-w-3xl space-y-3 p-4 lg:p-6">
      <h1 className="large-title">{title}</h1>
      {note && <p className="text-sm text-slate-600">{note}</p>}
      <div className="card grid gap-x-4 gap-y-3 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="p-fullName">Nome completo{req}</label><input id="p-fullName" className="input text-base" autoFocus={!initial.fullName} required value={v.fullName} onChange={(e) => setV({ ...v, fullName: e.target.value })} />{hint("fullName")}</div>
        <div><label className="label" htmlFor="p-birthDate">Data de nascimento{req}</label>
          <input id="p-birthDate" className="input text-base" inputMode="numeric" placeholder="dd/mm/aaaa" required maxLength={10} value={v.birthDate} onChange={(e) => setV({ ...v, birthDate: maskDate(e.target.value) })} />{hint("birthDate")}</div>
        <div><label className="label" htmlFor="p-sex">Sexo (para fórmulas e protocolos)</label>
          <select id="p-sex" className="input" value={v.sex} onChange={(e) => setV({ ...v, sex: e.target.value })}><option value="">Não informado</option><option value="F">Feminino</option><option value="M">Masculino</option></select>{hint("sex")}</div>
        <div><label className="label" htmlFor="p-email">E-mail</label><input id="p-email" type="email" className="input text-base" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />{hint("email")}</div>
        <div>
          <label className="label" htmlFor="p-mobile">Celular</label>
          <div className="flex gap-2">
            <select aria-label="País (DDI)" className="input w-[7.5rem] shrink-0 pr-7" value={v.ddi} onChange={(e) => setV({ ...v, ddi: e.target.value, mobile: maskPhone(v.mobile, e.target.value) })}>
              {COUNTRIES.map((c) => <option key={c.ddi + c.name} value={c.ddi}>{c.flag} +{c.ddi} {c.name}</option>)}
            </select>
            <input id="p-mobile" className="input min-w-0 flex-1 text-base" inputMode="tel" autoComplete="off" value={v.mobile} placeholder={v.ddi === "55" ? "(11) 98765-4321" : ""} onChange={(e) => setV({ ...v, mobile: maskPhone(e.target.value, v.ddi) })} />
          </div>
          {hint("mobile")}
        </div>
        <div><label className="label" htmlFor="p-cpf">CPF</label><input id="p-cpf" className="input text-base" inputMode="numeric" autoComplete="off" placeholder={cpfOnFile ? `${cpfOnFile} (em branco mantém o atual)` : "000.000.000-00"} value={v.cpf} onChange={(e) => setV({ ...v, cpf: maskCpf(e.target.value) })} />{hint("cpf")}</div>
        <div><label className="label" htmlFor="p-location">Local de atendimento</label>
          <select id="p-location" className="input" value={v.locationId} onChange={(e) => setV({ ...v, locationId: e.target.value })}>
            <option value="">{locations.length ? "Selecione" : "Nenhum local cadastrado"}</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          {!locations.length && <div className="mt-0.5 text-xs text-slate-500">Cadastre os locais em Configurações › Locais de atendimento.</div>}</div>
        <div className="sm:col-span-2"><label className="label" htmlFor="p-notes">Observação</label><textarea id="p-notes" className="input" rows={3} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="Ex.: indicado por…, horário preferido, atleta de…" /></div>
      </div>
      <p className="text-xs text-slate-500"><span className="text-red-600">*</span> Obrigatórios: nome e data de nascimento. O CPF é guardado criptografado e exibido mascarado. O cadastro registra o consentimento para tratamento de dados de saúde.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2"><button className="btn-primary">{submitLabel}</button>{backHref && <a className="btn" href={backHref}>Cancelar</a>}</div>
    </form>
  );
}
