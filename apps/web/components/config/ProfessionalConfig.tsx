"use client";
/** Configurações › Dados profissionais: aparecem no recibo (nome, CRN, CPF, telefone, endereço e cidade) e no PDF do plano (nome, CRN, telefone, Instagram e e-mail). */
import { useState } from "react";
import { Check } from "lucide-react";
import { api } from "@/lib/api-client";
import { maskCpf, maskPhone } from "@/lib/masks";

export interface ProfessionalData { fullName: string; crn: string; cpf: string; phone: string; address: string; city: string; email: string; instagram: string }

export function ProfessionalConfig({ initial }: { initial: ProfessionalData }) {
  const [f, setF] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof ProfessionalData, v: string) => { setF({ ...f, [k]: v }); setSaved(false); };
  return (
    <section className="card space-y-3 p-4" data-testid="config-profissional">
      <div>
        <h2 className="text-sm font-semibold">Dados profissionais</h2>
        <p className="text-xs text-slate-500">Saem no recibo e no PDF do plano alimentar do paciente.</p>
      </div>
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault(); setErr("");
        try { setF(await api<ProfessionalData>("/settings/professional", { method: "PUT", body: f })); setSaved(true); } catch (x) { setErr((x as Error).message); }
      }}>
        <div className="sm:col-span-2"><label className="label" htmlFor="pro-nome">Nome completo</label><input id="pro-nome" className="input" value={f.fullName} onChange={(e) => set("fullName", e.target.value)} /></div>
        <div><label className="label" htmlFor="pro-crn">CRN</label><input id="pro-crn" className="input" placeholder="Ex.: CRN-1 12345" value={f.crn} onChange={(e) => set("crn", e.target.value)} /></div>
        <div><label className="label" htmlFor="pro-cpf">CPF</label><input id="pro-cpf" className="input" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={(e) => set("cpf", maskCpf(e.target.value))} /></div>
        <div><label className="label" htmlFor="pro-tel">Telefone / celular</label><input id="pro-tel" className="input" inputMode="tel" placeholder="(00) 00000-0000" value={f.phone} onChange={(e) => set("phone", maskPhone(e.target.value, "55"))} /></div>
        <div><label className="label" htmlFor="pro-cidade">Cidade / UF</label><input id="pro-cidade" className="input" placeholder="Ex.: Brasília/DF" value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
        <div><label className="label" htmlFor="pro-email">E-mail</label><input id="pro-email" className="input" type="email" placeholder="voce@email.com" value={f.email ?? ""} onChange={(e) => set("email", e.target.value)} /></div>
        <div><label className="label" htmlFor="pro-insta">Instagram</label><input id="pro-insta" className="input" placeholder="@seuperfil" value={f.instagram ?? ""} onChange={(e) => set("instagram", e.target.value)} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="pro-end">Endereço</label><input id="pro-end" className="input" placeholder="Rua, número, sala, bairro, CEP" value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
        <div className="flex items-center justify-end gap-2 sm:col-span-2">
          {saved && <span className="flex items-center gap-1 text-xs text-ok"><Check size={14} /> Salvo</span>}
          {err && <span className="text-sm text-red-600">{err}</span>}
          <button className="btn-primary">Salvar dados profissionais</button>
        </div>
      </form>
    </section>
  );
}
