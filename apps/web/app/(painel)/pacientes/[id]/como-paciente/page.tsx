import Link from "next/link";
import { ArrowLeft, Eye } from "lucide-react";
import { PatientApp } from "@/components/PatientApp";

/** "Ver como paciente": o app do paciente dentro de uma moldura de celular, só para leitura. */
export default async function ComoPaciente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="flex flex-col items-center gap-4 p-4 lg:p-6">
      <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
        <Link href={`/pacientes/${id}`} className="btn"><ArrowLeft size={16} /> Voltar à ficha</Link>
        <p className="flex items-center gap-2 text-sm text-slate-600"><Eye size={16} className="text-brand-700" /> Você está vendo exatamente o que o paciente vê no app. Nada pode ser registrado aqui.</p>
      </div>
      {/* transform cria o bloco de contenção para os elementos "fixed" do app (barra de abas) */}
      <div className="relative h-[780px] w-[380px] max-w-full overflow-hidden rounded-[52px] border-[10px] border-navy-900 bg-[#f2f3f8] shadow-2xl shadow-navy-900/30 [transform:translateZ(0)]" data-testid="moldura-paciente">
        <div className="absolute left-1/2 top-2 z-50 h-6 w-28 -translate-x-1/2 rounded-full bg-navy-900" aria-hidden />
        <div className="h-full overflow-y-auto pt-6">
          <PatientApp previewPatientId={id} />
        </div>
      </div>
    </div>
  );
}
