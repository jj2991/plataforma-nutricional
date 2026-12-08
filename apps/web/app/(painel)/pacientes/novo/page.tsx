"use client";
import { useState } from "react";
import { ageOn, parseBirthDate, isValidCpf, normalizeMobile } from "@porcao/core";
import { api, ApiError } from "@/lib/api-client";

/** Cadastro: nome completo, nascimento, e-mail, celular com DDD e CPF — nesta ordem e em destaque. */
export default function NovoPaciente() {
  const [v, setV] = useState({ fullName: "", birthDate: "", email: "", mobile: "", cpf: "", sex: "" });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [err, setErr] = useState("");
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const bd = parseBirthDate(v.birthDate);
  const hints: Record<string, string> = {
    birthDate: v.birthDate ? (bd ? `${ageOn(bd)} anos` : "Data inválida") : "dd/mm/aaaa",
    mobile: v.mobile ? (normalizeMobile(v.mobile) ? "✓" : "Informe DDD + 9 dígitos") : "Ex.: (11) 98765-4321",
    cpf: v.cpf ? (isValidCpf(v.cpf) ? "✓ CPF válido" : "CPF inválido") : "Com ou sem pontuação",
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setErrors({});
    try {
      const p = await api("/patients", { body: v });
      window.location.href = `/pacientes/${p.id}?aba=anamnese`;
    } catch (e) {
      if (e instanceof ApiError) { setErr(e.message); setErrors((e.issues as Record<string, string[]>) ?? {}); }
    }
  }
  const F = (k: keyof typeof v, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={`p-${k}`}>{label}</label>
      <input id={`p-${k}`} className="input text-base" value={v[k]} onChange={set(k)} onPaste={(e) => { if (k === "cpf" || k === "mobile") { e.preventDefault(); setV((s) => ({ ...s, [k]: e.clipboardData.getData("text").trim() })); } }} {...props} />
      <div className={`mt-0.5 text-xs ${errors[k] ? "text-red-700" : "text-slate-500"}`}>{errors[k]?.[0] ?? hints[k] ?? ""}</div>
    </div>
  );
  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-3 p-4 lg:p-6">
      <h1 className="text-xl font-semibold">Novo paciente</h1>
      <div className="card space-y-3 p-4">
        {F("fullName", "1. Nome completo", { autoFocus: true, required: true })}
        {F("birthDate", "2. Data de nascimento", { placeholder: "dd/mm/aaaa", required: true })}
        {F("email", "3. E-mail", { type: "email", required: true })}
        {F("mobile", "4. Celular com DDD", { inputMode: "tel", required: true })}
        {F("cpf", "5. CPF", { inputMode: "numeric", required: true, autoComplete: "off" })}
        <div><label className="label" htmlFor="p-sex">Sexo (para fórmulas e protocolos)</label>
          <select id="p-sex" className="input" value={v.sex} onChange={set("sex")} required><option value="">Selecione</option><option value="F">Feminino</option><option value="M">Masculino</option></select></div>
      </div>
      <p className="text-xs text-slate-500">O CPF é guardado criptografado e exibido mascarado. O cadastro registra o consentimento para tratamento de dados de saúde.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className="btn-primary">Salvar e ir para a anamnese</button>
    </form>
  );
}
