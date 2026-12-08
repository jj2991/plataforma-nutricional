import Link from "next/link";
import { PatientSearch } from "@/components/PatientSearch";
export default function Pacientes() {
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4 lg:p-6">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Pacientes</h1><Link className="btn-primary" href="/pacientes/novo">Novo paciente</Link></div>
      <PatientSearch showArchivedToggle />
    </div>
  );
}
