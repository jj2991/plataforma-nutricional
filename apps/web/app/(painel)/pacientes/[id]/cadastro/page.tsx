"use client";
import { use, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { CadastroForm, EMPTY_CADASTRO, type CadastroValues } from "@/components/patient/CadastroForm";
import { maskDate, maskPhone } from "@/lib/masks";

/** Completar ou corrigir o cadastro (paciente trazido do Dietbox chega sem nascimento, sexo, contato e CPF). */
export default function CadastroPaciente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [initial, setInitial] = useState<CadastroValues | null>(null);
  const [cpfOnFile, setCpfOnFile] = useState<string | null>(null);
  useEffect(() => {
    api(`/patients/${id}`).then((p) => {
      const [y, m, d] = (p.birthDate ?? "").split("-");
      setCpfOnFile(p.cpfMasked ?? null);
      setInitial({ ...EMPTY_CADASTRO, fullName: p.fullName, birthDate: p.birthDate ? maskDate(`${d}${m}${y}`) : "", email: p.email ?? "", mobile: p.mobile ? maskPhone(p.mobile, "55") : "", cpf: "", sex: p.sex ?? "", notes: p.notes ?? "", locationId: p.locationId ?? "" });
    });
  }, [id]);
  if (!initial) return <div className="p-6 text-sm text-slate-500">Carregando…</div>;
  return (
    <CadastroForm initial={initial} title="Cadastro do paciente" submitLabel="Salvar cadastro"
      cpfOnFile={cpfOnFile} backHref={`/pacientes/${id}`}
      note={cpfOnFile ? "Por segurança o CPF não é mostrado aqui. Deixe em branco para manter o atual, ou digite um novo para trocar." : "Preencha o que falta e salve."}
      onSave={async (body) => { await api(`/patients/${id}`, { method: "PUT", body }); window.location.href = `/pacientes/${id}`; }} />
  );
}
