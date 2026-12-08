import Link from "next/link";
import { requireActor } from "@/lib/server";
import { LogoutButton } from "@/components/LogoutButton";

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
      <aside className="no-print border-b border-slate-200 bg-white lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-3 lg:block">
          <Link href="/" className="text-xl font-bold text-brand-800">Porção</Link>
          <div className="text-xs text-slate-500 lg:mt-1">{actor.name}</div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-800">{n.label}</Link>
          ))}
          <LogoutButton />
        </nav>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
