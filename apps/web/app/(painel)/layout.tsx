import { requireActor } from "@/lib/server";
import { PainelNav, type NavItem } from "@/components/PainelNav";
import { settingsSvc } from "@porcao/db/services";

const NAV: NavItem[] = [
  { href: "/", label: "Painel", short: "Início" },
  { href: "/pacientes", label: "Pacientes", short: "Pacientes" },
  { href: "/agenda", label: "Agenda", short: "Agenda" },
  { href: "/alimentos", label: "Meus materiais", short: "Materiais" },
  { href: "/financeiro", label: "Financeiro", short: "Financeiro" },
  { href: "/recados", label: "Recado do nutri", short: "Recado" },
  { href: "/configuracoes", label: "Configurações", short: "Ajustes" },
];

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor(["nutritionist", "secretary"]);
  const nav = NAV.filter((n) => (n.href === "/financeiro" ? actor.canSeeFinance : true)).filter((n) => actor.role === "nutritionist" || !["/biblioteca", "/recados"].includes(n.href));
  const ag = await settingsSvc.agendaSettings(actor);
  // Cores da agenda escolhidas em Configurações (valores já validados como #rrggbb).
  const agCss = `:root{--ag-consulta:${ag.colors.consulta};--ag-previsao:${ag.colors.previsao};--ag-livre:${ag.colors.livre}}`;
  return (
    <div className="flex min-h-screen flex-col pt-[env(safe-area-inset-top)] lg:flex-row">
      <style dangerouslySetInnerHTML={{ __html: agCss }} />
      <PainelNav items={nav} userName={actor.name} />
      <main className="min-w-0 flex-1 pb-28 lg:pb-0">{children}</main>
    </div>
  );
}
