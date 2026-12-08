import Link from "next/link";
import { requireActor } from "@/lib/server";
import { LogoutButton } from "@/components/LogoutButton";
import { BRAND } from "@/lib/brand";

const NAV = [
  { href: "/", label: "Painel" },
  { href: "/pacientes", label: "Pacientes" },
  { href: "/biblioteca", label: "Biblioteca de refeições" },
  { href: "/alimentos", label: "Alimentos" },
  { href: "/agenda", label: "Agenda" },
  { href: "/financeiro", label: "Financeiro" },
  { href: "/configuracoes", label: "Configurações" },
];

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor(["nutritionist", "secretary"]);
  const nav = NAV.filter((n) => (n.href === "/financeiro" ? actor.canSeeFinance : true)).filter((n) => actor.role === "nutritionist" || !["/biblioteca", "/configuracoes"].includes(n.href));
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="no-print bg-navy-900 text-white lg:w-56 lg:shrink-0">
        <div className="flex items-center justify-between px-4 py-3 lg:block">
          <Link href="/" className="flex items-center gap-2"><img src={BRAND.logo.white} alt="Logo" className="h-8 w-auto" /><span className="text-xs leading-tight text-navy-100">{BRAND.name}</span></Link>
          <div className="text-xs text-navy-100/80 lg:mt-2">{actor.name}</div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-navy-100 hover:bg-navy-800 hover:text-white">{n.label}</Link>
          ))}
          <LogoutButton />
        </nav>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
