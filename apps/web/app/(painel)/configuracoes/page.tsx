import { requireActor } from "@/lib/server";
import { foodsSvc, settingsSvc } from "@porcao/db/services";
import { AgendaConfig } from "@/components/config/AgendaConfig";
import { NoticeConfig } from "@/components/config/NoticeConfig";
import { LocationsConfig } from "@/components/config/LocationsConfig";
import { ProfessionalConfig } from "@/components/config/ProfessionalConfig";
import { ThemePicker } from "@/components/ThemePicker";

export const dynamic = "force-dynamic";
const INTEGRATIONS = [
  ["SMTP_URL", "E-mail (convites, recuperação de conta, lembretes)"],
  ["WHATSAPP_BUSINESS_TOKEN", "WhatsApp Business (lembretes e mensagens)"],
  ["GOOGLE_CALENDAR_CLIENT_ID", "Google Agenda"],
  ["FATSECRET_CLIENT_ID", "FatSecret (produtos de marca — dados do Brasil exigem edição Premier)"],
  ["EXPO_PUSH", "Notificações push (Expo)"],
  ["VIDEO_PROVIDER", "Teleconsulta (provedor de vídeo)"],
  ["CANVA", "Canva (materiais)"],
] as const;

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
      <NoticeConfig />
      <ProfessionalConfig initial={professional} />
      <AgendaConfig initial={agenda} />
      <LocationsConfig />
      <section className="card p-4">
        <h2 className="mb-2 text-sm font-semibold">Integrações — situação real</h2>
        <table className="w-full text-sm"><tbody>{INTEGRATIONS.map(([k, l]) => {
          const ok = !!process.env[k];
          return <tr key={k} className="border-t border-navy-900/[0.06]"><td className="py-1.5">{l}</td><td className="text-right"><span className={`chip ${ok ? "bg-green-50 text-ok" : "bg-amber-50 text-warn"}`}>{ok ? "configurada" : "aguardando credencial"}</span></td></tr>;
        })}</tbody></table>
      </section>
      <section className="card p-4 text-sm">
        <h2 className="mb-2 text-sm font-semibold">Bases de alimentos</h2>
        {sources.map((s) => <div key={s.code}>{s.name}: <b>{s.status}</b></div>)}
      </section>
      <section className="card p-4 text-sm text-slate-600">
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Identidade, privacidade e equipe</h2>
        <p>Cores e marca: <code>apps/web/app/globals.css</code> e tabela <code>nutritionist_settings</code>. Retenção padrão: 20 anos (prontuário). Exportação e anonimização por paciente em “Cadastro e acesso”. Toda visualização de CPF completo, exportação e publicação fica na auditoria.</p>
      </section>
    </div>
  );
}
