"use client";
import { useState } from "react";
import { Check, Download, Share, SquarePlus, X } from "lucide-react";
import { useInstallApp } from "@/lib/install-app";
import { api } from "@/lib/api-client";
import { BRAND } from "@/lib/brand";

export default function Entrar() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const install = useInstallApp();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await api("/auth/login", { body: { email, password } });
      try { localStorage.removeItem("porcao:app-hoje"); } catch { /* ok */ } // dados do app de outro login neste aparelho
      window.location.href = r.actor.role === "patient" ? "/paciente" : "/";
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <main className="fixed inset-0 flex items-center justify-center overflow-y-auto overflow-x-hidden overscroll-none bg-navy-900 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      {/* Manchas de cor desfocadas atrás do vidro */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/50 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-[28rem] w-[28rem] rounded-full bg-indigo-500/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute left-1/3 top-1/2 h-64 w-64 rounded-full bg-brand-300/20 blur-3xl" />
      <form onSubmit={submit} className="relative w-full max-w-sm space-y-4 rounded-[32px] border border-white/15 bg-white/10 p-6 text-white shadow-2xl shadow-black/30 backdrop-blur-2xl backdrop-saturate-150 [&_.input]:border-white/20 [&_.input]:bg-white/90 [&_.label]:text-white/70">
        <div className="mb-2 flex flex-col items-center gap-3 pb-2 pt-2">
          <img src={BRAND.logo.green} alt="Logo" className="h-16 w-auto drop-shadow-[0_6px_20px_rgba(70,157,83,0.45)]" />
          <div className="text-center leading-tight">
            <p className="text-[15px] font-semibold text-white/90" data-testid="nome-nutri">{BRAND.name}</p>
            <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-white/60" data-testid="cargo-nutri">Nutricionista</p>
          </div>
        </div>
        <div><label className="label" htmlFor="email">Paciente</label><input id="email" className="input" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="label" htmlFor="senha">Senha</label><input id="senha" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <p className="text-center text-xs text-white/70" data-testid="dica-paciente">Paciente: entre com o e-mail do seu cadastro. A senha é o seu CPF (só os números).</p>
        {err && <p className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100" role="alert">{err}</p>}
        <button className="btn-primary w-full py-3 text-[15px]" disabled={busy}>Entrar</button>
        {!install.installed && (
          <button type="button" className="btn-ghost w-full justify-center text-white/80 hover:bg-white/10" onClick={install.run} data-testid="baixar-app">
            <Download size={16} aria-hidden /> Baixar aplicativo
          </button>
        )}
        {install.hint && <p className="whitespace-pre-line rounded-xl bg-white/10 px-3 py-2 text-center text-xs text-white/80" data-testid="baixar-app-dica">{install.hint}</p>}
      </form>
      {install.iosGuide && <IosInstallGuide onClose={install.closeIosGuide} />}
    </main>
  );
}

/** iPhone: passo a passo para salvar o app na Tela de Início (a Apple não permite instalar com um clique). */
function IosInstallGuide({ onClose }: { onClose: () => void }) {
  const step = (n: number, Icon: typeof Share, text: React.ReactNode) => (
    <li className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold">{n}</span>
      <span className="flex-1 text-[15px] leading-snug">{text}</span>
      <Icon size={24} className="shrink-0 text-white/90" aria-hidden />
    </li>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label="Salvar o app no iPhone" onClick={onClose} data-testid="guia-ios">
      <div className="w-full max-w-sm space-y-3 rounded-[28px] border border-white/15 bg-navy-900 p-5 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Salvar o app no iPhone</h2><button type="button" className="grid size-8 place-items-center rounded-full bg-white/10" onClick={onClose} aria-label="Fechar"><X size={16} aria-hidden /></button></div>
        <p className="text-sm text-white/70">No iPhone a Apple não deixa instalar com um toque só. São 3 toques no Safari:</p>
        <ol className="space-y-2">
          {step(1, Share, <>Toque em <b>Compartilhar</b> (o quadrado com a seta). Se não aparecer, toque antes em <b>⋯</b>.</>)}
          {step(2, SquarePlus, <>Toque em <b>Adicionar à Tela de Início</b> (role a lista, se precisar).</>)}
          {step(3, Check, <>Toque em <b>Adicionar</b>, no canto de cima.</>)}
        </ol>
        <p className="text-xs text-white/60">Pronto: o ícone verde aparece na tela do celular e abre o app direto, sem barra do navegador. Se abriu este link pelo WhatsApp, abra primeiro no Safari.</p>
        <button type="button" className="btn-primary w-full py-3" onClick={onClose}>Entendi</button>
      </div>
    </div>
  );
}
