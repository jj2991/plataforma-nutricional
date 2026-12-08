import { requireActor } from "@/lib/server";
import { PainelNav, type NavItem } from "@/components/PainelNav";

const NAV: NavItem[] = [
  { href: "/", label: "Painel", short: "Início" },
  { href: "/pacientes", label: "Pacientes", short: "Pacientes" },
  { href: "/biblioteca", label: "Biblioteca", short: "Biblioteca" },
  { href: "/agenda", label: "Agenda", short: "Agenda" },
  { href: "/alimentos", label: "Alimentos", short: "Alimentos" },
  { href: "/financeiro", label: "Financeiro", short: "Financeiro" },
  { href: "/configuracoes", label: "Configurações", short: "Ajustes" },
];

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor(["nutritionist", "secretary"]);
  const nav = NAV.filter((n) => (n.href === "/financeiro" ? actor.canSeeFinance : true)).filter((n) => actor.role === "nutritionist" || !["/biblioteca", "/configuracoes"].includes(n.href));
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <PainelNav items={nav} userName={actor.name} />
      <main className="min-w-0 flex-1 pb-28 lg:pb-0">{children}</main>
    </div>
  );
}
