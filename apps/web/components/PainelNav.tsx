"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, CalendarDays, Ellipsis, LayoutGrid, LogOut, Megaphone, Salad, Settings, Users, Wallet, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { BRAND } from "@/lib/brand";

const ICONS = { "/": LayoutGrid, "/pacientes": Users, "/biblioteca": BookOpen, "/alimentos": Salad, "/agenda": CalendarDays, "/financeiro": Wallet, "/recados": Megaphone, "/configuracoes": Settings } as const;
export type NavItem = { href: keyof typeof ICONS; label: string; short: string };

async function sair() { await api("/auth/logout", { method: "POST" }); window.location.href = "/entrar"; }

/** Menu do painel: barra lateral de vidro no computador; barra de abas inferior (estilo iPhone) no celular. */
export function PainelNav({ items, userName }: { items: NavItem[]; userName: string }) {
  const path = usePathname();
  const [mais, setMais] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const main = items.slice(0, 4);
  const extra = items.slice(4);
  return (
    <>
      {/* Computador: barra lateral flutuante */}
      <aside className="no-print sticky top-0 hidden h-screen shrink-0 p-3 lg:block lg:w-64">
        <div className="glass-dark flex h-full flex-col rounded-[28px] p-3">
          <Link href="/" className="flex items-center gap-3 px-2 pb-4 pt-2">
            <img src={BRAND.logo.white} alt="Logo" className="h-9 w-auto" />
            <span className="text-[15px] font-semibold leading-tight text-white">{BRAND.name}</span>
          </Link>
          <nav className="flex flex-1 flex-col gap-0.5">
            {items.map((n) => { const I = ICONS[n.href]; const on = active(n.href); return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] font-medium transition ${on ? "bg-white/15 text-white shadow-inner shadow-white/5" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>
                <I size={18} strokeWidth={on ? 2.4 : 1.9} className={on ? "text-brand-200" : ""} />{n.label}
              </Link>); })}
          </nav>
          <div className="mt-2 flex items-center gap-2 rounded-2xl bg-white/[0.07] p-2">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-500 text-sm font-bold text-white">{userName.replace(/^(Dra?\.?\s+)/i, "").charAt(0)}</div>
            <div className="min-w-0 flex-1 truncate text-[13px] text-white/85">{userName}</div>
            <button onClick={sair} className="rounded-full p-2 text-white/60 transition hover:bg-white/10 hover:text-white" aria-label="Sair" title="Sair"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      {/* Celular: barra superior de vidro */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-white/40 bg-white/60 px-4 py-2.5 backdrop-blur-2xl backdrop-saturate-150 lg:hidden">
        <Link href="/" className="flex items-center gap-2"><img src={BRAND.logo.navy} alt="Logo" className="h-7 w-auto" /><span className="text-[13px] font-semibold text-navy-900">{BRAND.name}</span></Link>
        <div className="grid h-8 w-8 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{userName.replace(/^(Dra?\.?\s+)/i, "").charAt(0)}</div>
      </header>

      {/* Celular: barra de abas inferior */}
      <nav className="no-print fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-[26px] glass bg-white/80 px-1 py-1.5 lg:hidden" style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}>
        {main.map((n) => { const I = ICONS[n.href]; const on = active(n.href); return (
          <Link key={n.href} href={n.href} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold ${on ? "text-brand-700" : "text-slate-500"}`}><I size={22} strokeWidth={on ? 2.4 : 1.8} />{n.short}</Link>); })}
        <button onClick={() => setMais(true)} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold ${extra.some((n) => active(n.href)) ? "text-brand-700" : "text-slate-500"}`}><Ellipsis size={22} />Mais</button>
      </nav>

      {/* Folha "Mais" (como um action sheet do iOS) */}
      {mais && (
        <div className="fixed inset-0 z-50 flex items-end bg-navy-900/30 p-3 backdrop-blur-sm lg:hidden" onClick={() => setMais(false)}>
          <div className="glass w-full rounded-[28px] p-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-3 py-2"><span className="text-[13px] font-semibold text-slate-500">{userName}</span><button onClick={() => setMais(false)} className="rounded-full bg-navy-900/[0.06] p-1.5" aria-label="Fechar"><X size={16} /></button></div>
            {extra.map((n) => { const I = ICONS[n.href]; return (
              <Link key={n.href} href={n.href} onClick={() => setMais(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-[16px] font-medium text-navy-900 active:bg-white/70"><span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-600 text-white"><I size={17} /></span>{n.label}</Link>); })}
            <button onClick={sair} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-[16px] font-medium text-red-600 active:bg-white/70"><span className="grid h-8 w-8 place-items-center rounded-xl bg-red-500 text-white"><LogOut size={17} /></span>Sair</button>
          </div>
        </div>
      )}
    </>
  );
}
