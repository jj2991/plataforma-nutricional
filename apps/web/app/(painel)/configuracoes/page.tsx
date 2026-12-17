import { requireActor } from "@/lib/server";
import { foodsSvc, settingsSvc } from "@porcao/db/services";
import { AgendaConfig } from "@/components/config/AgendaConfig";
import { LocationsConfig } from "@/components/config/LocationsConfig";
import { ProfessionalConfig } from "@/components/config/ProfessionalConfig";
import { ThemePicker } from "@/components/ThemePicker";

export const dynamic = "force-dynamic";

export default async function Config() {
  const actor = await requireActor(["nutritionist", "secretary"]);
  // A secretária só escolhe a aparência (modo noturno) do aparelho dela.
  if (actor.role !== "nutritionist") return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 lg:p-6"><h1 className="large-title">Configurações</h1><ThemePicker /></div>
  );
  const [agenda, professional] = await Promise.all([settingsSvc.agendaSettings(actor), settingsSvc.professionalData(actor)]);
  const sources = await foodsSvc.listSources();
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 lg:p-6">
      <h1 className="large-title">Configurações</h1>
      <ThemePicker />
      <ProfessionalConfig initial={professional} />
      <AgendaConfig initial={agenda} />
      <LocationsConfig />
      <section className="card p-4 text-sm">
        <h2 className="mb-2 text-sm font-semibold">Bases de alimentos</h2>
        {/* Só as bases em uso (Jorge, 17/12: sem TBCA e FatSecret, que ainda aguardam) */}
        {sources.filter((s) => !/aguardando/i.test(s.status)).map((s) => <div key={s.code}>{s.name}: <b>{s.status}</b></div>)}
      </section>
      <section className="card p-4 text-sm text-slate-600">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Identidade, privacidade e equipe</h2>
        <p>Cores e marca: <code>apps/web/app/globals.css</code> e tabela <code>nutritionist_settings</code>. Retenção padrão: 20 anos (prontuário). Exportação e anonimização por paciente em “Cadastro e acesso”. Toda visualização de CPF completo, exportação e publicação fica na auditoria.</p>
      </section>
    </div>
  );
}
