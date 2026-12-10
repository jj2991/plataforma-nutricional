"use client";
import { api } from "@/lib/api-client";
import { CadastroForm } from "@/components/patient/CadastroForm";

export default function NovoPaciente() {
  return (
    <CadastroForm title="Novo paciente" submitLabel="Salvar e ir para a anamnese" onSave={async (body) => {
      const p = await api("/patients", { body });
      window.location.href = `/pacientes/${p.id}?aba=anamnese`;
    }} />
  );
}
